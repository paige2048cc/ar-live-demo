#!/usr/bin/env python3
"""Prepare independent, indexed right-hand meshes from official BodyParts3D OBJ.

No reference HTML or embedded model payload is read by this script.
Dependencies: scripts/requirements-xray.txt. See docs/xray-data.md.
"""
from __future__ import annotations
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import urllib.request
import zipfile

import fast_simplification
import numpy as np
import trimesh

ROOT = Path(__file__).resolve().parents[1]
BASE_URL = 'https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/'
SOURCE_FILES = ('partof_BP3D_4.0_obj_99.zip', 'partof_parts_list_e.txt', 'partof_element_parts.txt')
ATTRIBUTION = 'BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International'
BONE_LIMIT = 300
PALM_LIMIT = 3000
TOTAL_BYTES_LIMIT = 200_000
# Thumb metacarpal is articulated separately: 15 segments, 14 actual phalanges.
FINGERS = (
    ('thumb', ('right first metacarpal bone', 'proximal phalanx of right thumb', 'distal phalanx of right thumb'), (1, 2, 3, 4)),
    ('index', tuple(f'{part} phalanx of right index finger' for part in ('proximal', 'middle', 'distal')), (5, 6, 7, 8)),
    ('middle', tuple(f'{part} phalanx of right middle finger' for part in ('proximal', 'middle', 'distal')), (9, 10, 11, 12)),
    ('ring', tuple(f'{part} phalanx of right ring finger' for part in ('proximal', 'middle', 'distal')), (13, 14, 15, 16)),
    ('little', tuple(f'{part} phalanx of right little finger' for part in ('proximal', 'middle', 'distal')), (17, 18, 19, 20)),
)
CARPALS = tuple('right ' + name for name in ('scaphoid', 'lunate', 'triquetral', 'pisiform', 'trapezium', 'trapezoid', 'capitate', 'hamate'))
PALM_PARTS = CARPALS + tuple(f'right {n} metacarpal bone' for n in ('second', 'third', 'fourth', 'fifth'))


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def unit(vector: np.ndarray) -> np.ndarray:
    length = np.linalg.norm(vector)
    if not np.isfinite(length) or length < 1e-10:
        raise ValueError('Cannot construct a frame from a degenerate direction.')
    return vector / length


def numbers(value):
    return np.asarray(value).round(9).tolist()


def load_sources(source_dir: Path, download: bool):
    source_dir.mkdir(parents=True, exist_ok=True)
    for name in SOURCE_FILES:
        path = source_dir / name
        if not path.exists():
            if not download:
                raise FileNotFoundError(f'{path}: use --download or supply an existing source directory.')
            # Write atomically: an interrupted download cannot be mistaken for complete data.
            temporary = path.with_suffix(path.suffix + '.partial')
            print(f'Downloading official source: {name}', flush=True)
            try:
                with urllib.request.urlopen(BASE_URL + name, timeout=180) as response, temporary.open('wb') as out:
                    while chunk := response.read(1024 * 1024):
                        out.write(chunk)
                temporary.replace(path)
            finally:
                temporary.unlink(missing_ok=True)
    provenance = [{'file': name, 'url': BASE_URL + name, 'sha256': sha256((source_dir / name).read_bytes())} for name in SOURCE_FILES]
    lock = json.loads((Path(__file__).with_name('bodyparts3d-source-lock.json')).read_text())
    if provenance != lock['files']:
        raise ValueError('Official source checksum changed. Review the upstream files before updating the lock.')
    with (source_dir / SOURCE_FILES[1]).open() as f:
        by_name = {row['en']: row for row in csv.DictReader(f, delimiter='\t')}
    elements: dict[str, list[str]] = {}
    with (source_dir / SOURCE_FILES[2]).open() as f:
        for row in csv.reader(f, delimiter='\t'):
            if len(row) == 3:
                elements.setdefault(row[0], []).append(row[2])
    return by_name, elements, provenance


def clean_mesh(vertices, faces) -> trimesh.Trimesh:
    mesh = trimesh.Trimesh(vertices=vertices, faces=faces, process=True, validate=True)
    mesh.remove_unreferenced_vertices()
    if len(mesh.vertices) < 4 or not np.isfinite(mesh.vertices).all() or not len(mesh.faces):
        raise ValueError('Invalid or empty source mesh.')
    return mesh


def reduce_mesh(mesh: trimesh.Trimesh, limit: int) -> trimesh.Trimesh:
    # Every component is simplified independently so small wrist bones survive.
    goal = min(limit, max(12, int(len(mesh.vertices) * .88)))
    target_faces = max(8, int(len(mesh.faces) * goal / len(mesh.vertices)))
    for _ in range(16):
        vertices, faces = fast_simplification.simplify(
            np.asarray(mesh.vertices, dtype=np.float64), np.asarray(mesh.faces, dtype=np.int32),
            target_count=target_faces, agg=7.0,
        )
        result = clean_mesh(vertices, faces)
        if len(result.vertices) <= goal:
            return result
        target_faces = max(8, int(target_faces * .85))
    raise ValueError(f'Could not meet {goal}-vertex budget; no oversized output was written.')


def long_axis(mesh: trimesh.Trimesh, toward: np.ndarray) -> np.ndarray:
    points = np.asarray(mesh.vertices)
    _, vectors = np.linalg.eigh(np.cov(points.T))
    axis = vectors[:, -1]
    return axis if np.dot(axis, toward) > 0 else -axis


def bone_frame(mesh: trimesh.Trimesh, toward: np.ndarray, across: np.ndarray):
    points = np.asarray(mesh.vertices)
    x = unit(long_axis(mesh, toward))
    y = unit(across - x * np.dot(across, x))
    z = unit(np.cross(x, y))
    center = points.mean(axis=0)
    projection = (points - center) @ x
    near = points[projection <= np.quantile(projection, .1)].mean(axis=0)
    # Proximal end plane is exactly x=0; distal end plane is exactly x=1.
    origin = near + x * (projection.min() - np.dot(near - center, x))
    length = float(np.ptp(projection))
    return origin, np.column_stack((x, y, z)), length


def local_to_source(origin: np.ndarray, basis: np.ndarray, scale: float) -> np.ndarray:
    matrix = np.eye(4)
    matrix[:3, :3] = basis * scale
    matrix[:3, 3] = origin
    return matrix


def preview_svg(output: Path, records, geometries):
    # Offline scientific inspection only. No gameplay, shaders, Three.js, or camera.
    all_triangles = []
    world_points = []
    for record in records:
        points, faces = geometries[record['id']]
        m = np.array(record['localToSource']).reshape(4, 4, order='F')
        source = points @ m[:3, :3].T + m[:3, 3]
        world_points.extend(source)
        for face in faces:
            all_triangles.append(source[face])
    world_points = np.array(world_points)
    lo, hi = world_points.min(axis=0), world_points.max(axis=0)
    scale = min(390 / (hi[0] - lo[0]), 650 / (hi[2] - lo[2]))
    def screen(p):
        return (35 + (p[0] - lo[0]) * scale, 70 + (p[2] - lo[2]) * scale)
    polygons = []
    for triangle in sorted(all_triangles, key=lambda tri: tri[:, 1].mean(), reverse=True):
        normal = unit(np.cross(triangle[1] - triangle[0], triangle[2] - triangle[0]))
        grey = int(120 + 100 * abs(normal[1]))
        points = ' '.join(f'{x:.2f},{y:.2f}' for x, y in map(screen, triangle))
        polygons.append(f'<polygon points="{points}" fill="rgb({grey},{grey},{grey})" stroke="#324057" stroke-width="0.13"/>')
    # A second panel proves that all 15 articulated mesh axes are normalized.
    for i, record in enumerate(records[1:]):
        points, faces = geometries[record['id']]
        y = 85 + i * 42
        polygons.append(f'<text x="510" y="{y - 10}" fill="#d8e3f3" font-size="11">{record["id"]} · {len(points)} vertices</text>')
        for face in faces:
            tri = points[face]
            xy = ' '.join(f'{510+p[0]*130:.2f},{y+p[1]*50:.2f}' for p in tri)
            polygons.append(f'<polygon points="{xy}" fill="#dce6f2" fill-opacity="0.08" stroke="#8dabbf" stroke-width="0.2"/>')
        polygons.append(f'<path d="M510 {y}h130" stroke="#fa738d" stroke-width="0.5"/><circle cx="510" cy="{y}" r="2" fill="#fa738d"/>')
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="820" height="800" viewBox="0 0 820 800"><rect width="820" height="800" fill="#111b2b"/><g font-family="system-ui,sans-serif"><text x="35" y="30" fill="white" font-size="18">BodyParts3D · right hand source pose</text><text x="510" y="30" fill="white" font-size="18">Local +X axes · length 1</text>' + ''.join(polygons) + '<text x="35" y="754" fill="#b1c4dd" font-size="11">15 articulated segments = thumb metacarpal + 14 phalanges. Palm excludes thumb metacarpal.</text><text x="35" y="778" fill="#b1c4dd" font-size="10">BodyParts3D, © The Database Center for Life Science · CC BY 4.0 · simplified and realigned</text></g></svg>\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-dir', type=Path, default=ROOT / '.cache/bodyparts3d')
    parser.add_argument('--download', action='store_true')
    parser.add_argument('--output-dir', type=Path, default=ROOT / 'public/assets/xray')
    parser.add_argument('--preview', type=Path, default=ROOT / 'docs/xray-model-preview.svg')
    args = parser.parse_args()
    by_name, elements, provenance = load_sources(args.source_dir, args.download)
    sources = {}
    with zipfile.ZipFile(args.source_dir / SOURCE_FILES[0]) as archive:
        for name in PALM_PARTS + tuple(name for _, names, _ in FINGERS for name in names):
            part = by_name[name]
            ids = sorted(elements[part['concept id']])
            if any(not element.startswith('FJ') or not element[2:].isdigit() for element in ids):
                raise ValueError(f'Unexpected element filename for {name}.')
            meshes = [trimesh.load(io.BytesIO(archive.read('partof_BP3D_4.0_obj_99/' + element + '.obj')), file_type='obj', force='mesh', process=True) for element in ids]
            mesh = trimesh.util.concatenate(meshes)
            sources[name] = (clean_mesh(mesh.vertices, mesh.faces), {'conceptId': part['concept id'], 'representationId': part['representation id'], 'name': name, 'elements': [element + '.obj' for element in ids]})
    center = lambda name: np.asarray(sources[name][0].vertices).mean(axis=0)
    across = unit(center('proximal phalanx of right little finger') - center('proximal phalanx of right index finger'))
    frames = {}
    for _, names, _ in FINGERS:
        for i, name in enumerate(names):
            direction = center(names[min(i + 1, 2)]) - center(names[max(0, i - 1)])
            frames[name] = bone_frame(sources[name][0], direction, across)
    carpal_points = np.concatenate([sources[name][0].vertices for name in CARPALS])
    forward = long_axis(sources['right third metacarpal bone'][0], center('proximal phalanx of right middle finger') - center('right lunate'))
    wrist = carpal_points[carpal_points @ forward <= np.quantile(carpal_points @ forward, .08)].mean(axis=0)
    index = frames['proximal phalanx of right index finger'][0]
    little = frames['proximal phalanx of right little finger'][0]
    x = unit(little - index)
    raw_y = (index + little) / 2 - wrist
    y = unit(raw_y - x * np.dot(raw_y, x))
    basis = np.column_stack((x, y, unit(np.cross(x, y))))
    palm_scale = float(np.linalg.norm(frames['proximal phalanx of right middle finger'][0] - wrist))
    joint_sources = {0: wrist}
    for _, names, joints in FINGERS:
        for name, joint in zip(names, joints): joint_sources[joint] = frames[name][0]
        origin, bone_basis, length = frames[names[-1]]
        joint_sources[joints[-1]] = origin + bone_basis[:, 0] * length
    buffer = bytearray()
    records, geometries = [], {}
    def append_mesh(mesh_id, mesh, origin, mesh_basis, scale, information):
        local = (np.asarray(mesh.vertices) - origin) @ mesh_basis / scale
        local = np.asarray(local, dtype='<f4')
        faces = np.asarray(mesh.faces, dtype='<u2')
        if not np.isfinite(local).all() or len(local) >= 65536 or faces.max() >= len(local): raise ValueError('Invalid output mesh.')
        while len(buffer) % 4: buffer.append(0)
        position_offset = len(buffer); buffer.extend(local.tobytes())
        index_offset = len(buffer); buffer.extend(faces.tobytes())
        record = {'id': mesh_id, 'vertexCount': len(local), 'triangleCount': len(faces),
                  'positions': {'byteOffset': position_offset, 'componentType': 'float32', 'components': 3},
                  'indices': {'byteOffset': index_offset, 'componentType': 'uint16', 'count': int(faces.size)},
                  'bounds': {'min': numbers(local.min(axis=0)), 'max': numbers(local.max(axis=0))},
                  'localToSource': numbers(local_to_source(origin, mesh_basis, scale).flatten(order='F')),
                  **information}
        records.append(record); geometries[mesh_id] = (local, faces)
    palm_vertices = sum(len(sources[name][0].vertices) for name in PALM_PARTS)
    palm_meshes, components = [], []
    vertex_cursor = triangle_cursor = 0
    for name in PALM_PARTS:
        source, info = sources[name]
        result = reduce_mesh(source, int(2800 * len(source.vertices) / palm_vertices))
        components.append({**info, 'sourceVertexCount': len(source.vertices), 'vertexCount': len(result.vertices), 'vertexOffset': vertex_cursor, 'triangleOffset': triangle_cursor, 'triangleCount': len(result.faces)})
        vertex_cursor += len(result.vertices); triangle_cursor += len(result.faces); palm_meshes.append(result)
    append_mesh('palm', trimesh.util.concatenate(palm_meshes), wrist, basis, palm_scale,
                {'kind': 'palm', 'anchors': {str(i): numbers((joint_sources[i] - wrist) @ basis / palm_scale) for i in (0, 5, 17)}, 'sourceComponents': components})
    for finger, names, joints in FINGERS:
        for i, name in enumerate(names):
            source, info = sources[name]
            reduced = reduce_mesh(source, BONE_LIMIT)
            # Recompute extrema after simplification so the final x range is exactly [0,1].
            origin, bone_basis, length = bone_frame(reduced, frames[name][1][:, 0], across)
            append_mesh(f'{finger}-{i + 1}', reduced, origin, bone_basis, length,
                        {'kind': 'metacarpal' if finger == 'thumb' and i == 0 else 'phalanx', 'joints': list(joints[i:i+2]), 'source': info, 'sourceVertexCount': len(source.vertices), 'sourceLength': round(length, 9)})
    if records[0]['vertexCount'] > PALM_LIMIT or any(r['vertexCount'] > BONE_LIMIT for r in records[1:]): raise ValueError('Vertex budget exceeded.')
    metadata = {'schemaVersion': 1, 'binary': 'hand.bin', 'byteOrder': 'little-endian', 'binaryByteLength': len(buffer), 'binarySha256': sha256(buffer),
        'source': {'database': 'BodyParts3D', 'release': '4.0', 'variant': 'PART-OF, 99% polygon reduction', 'files': provenance},
        'license': {'spdx': 'CC-BY-4.0', 'url': 'https://creativecommons.org/licenses/by/4.0/', 'databaseLicenseUrl': 'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html', 'attribution': ATTRIBUTION, 'changes': 'Meshes simplified, merged where applicable, and realigned to normalized local coordinates.'},
        'structure': {'sourceHand': 'Right', 'articulatedSegments': 15, 'phalanges': 14, 'palmParts': 12, 'thumbMetacarpalInPalm': False},
        'coordinateSystem': {'matrices': 'column-major localToSource, source OBJ units', 'bones': 'right-handed; +X proximal to distal, proximal end plane x=0, distal end plane x=1; +Y projected index-to-little knuckle direction', 'palm': 'origin wrist; +X index-to-little MCP, +Y toward fingers orthogonal to X, +Z=X cross Y; unit wrist-to-middle MCP length', 'leftHand': {'method': 'Reflect local geometry Z, reverse triangle winding and recompute normals. Do not mirror stage or camera X.', 'reflection': [1, 1, -1]}, 'normals': 'Compute smooth vertex normals from indexed triangles once at mode initialization.'},
        'referenceJointsInPalmSpace': {str(i): numbers((joint_sources[i] - wrist) @ basis / palm_scale) for i in range(21)},
        'meshes': records}
    encoded = (json.dumps(metadata, ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode()
    if len(buffer) + len(encoded) > TOTAL_BYTES_LIMIT: raise ValueError('Combined binary + JSON exceeds 200 KB.')
    args.output_dir.mkdir(parents=True, exist_ok=True)
    (args.output_dir / 'hand.bin').write_bytes(buffer)
    (args.output_dir / 'hand.json').write_bytes(encoded)
    preview_svg(args.preview, records, geometries)
    print(json.dumps({'binaryBytes': len(buffer), 'metadataBytes': len(encoded), 'totalBytes': len(buffer) + len(encoded), 'vertices': sum(r['vertexCount'] for r in records), 'triangles': sum(r['triangleCount'] for r in records), 'palmVertices': records[0]['vertexCount'], 'maxSegmentVertices': max(r['vertexCount'] for r in records[1:]), 'meshes': len(records)}, indent=2))


if __name__ == '__main__':
    main()
