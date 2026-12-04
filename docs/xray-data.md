# X0 hand geometry

The hand geometry comes solely from the official BodyParts3D Release 4.0 PART-OF archive with 99% polygon reduction. The reference HTML was inspected for the articulated-thumb arrangement only. Its code and embedded geometry are not inputs to the preparation script.

## Rebuild locally

```sh
python3 -m venv .venv-xray
.venv-xray/bin/python -m pip install -r scripts/requirements-xray.txt
.venv-xray/bin/python scripts/prepare-xray.py --download
```

An existing download can be reused with `--source-dir /path/to/source`. Required source filenames, official URLs and SHA-256 checksums are in `scripts/bodyparts3d-source-lock.json`. The script refuses changed upstream files until that lock is reviewed. Downloaded OBJ archives stay in ignored `.cache/bodyparts3d`, and Python dependencies stay outside the Vite runtime. The script does not read the reference HTML.

Outputs: `public/assets/xray/hand.bin`, `hand.json`, and an **offline-only** inspection figure at `docs/xray-model-preview.svg`. `npm run build` copies only the public binary and metadata, not the source archive, Python tools or inspection figure. X0 does not import Three.js, add an X-Ray gift, or request the geometry from the live application.

## Structure

Following the reference's anatomical partition, the 15 articulated segments comprise **one thumb metacarpal and 14 phalanges**, not 15 phalanges. Thumb segments follow joints 1→2→3→4. Four other fingers each have three phalanges. The merged palm contains 8 carpals and the remaining 4 metacarpals. Thumb metacarpal FMA24464 is excluded from the palm, so it is not rendered twice. Only official right-hand OBJ meshes are used.

Each component is independently reduced using quadric error simplification, then cleaned and checked. Every finger segment has at most 300 vertices; the combined palm has at most 3000. Final binary plus UTF-8 metadata must total under 200,000 bytes; the processor fails if any limit is exceeded.

## Coordinates and format

- Articulated mesh: PCA long axis, oriented from proximal to distal using the finger chain; +X is the long axis. The proximal extremal plane is x=0 and distal plane x=1. The proximal anchor is the proximal-cap centroid projected onto the proximal end plane. Transverse dimensions use the same uniform scale as length; no cross-section is stretched.
- Bone +Y is the index-to-little knuckle direction projected perpendicular to +X; +Z is X×Y. This definition supplies a consistent roll reference without copying the reference implementation.
- Palm: origin at an estimate of the wrist joint from the proximal carpal surface; +X runs from index MCP toward little MCP. +Y points toward the fingers orthogonal to X; +Z=X×Y. Unit length is wrist-to-middle MCP distance. Metadata stores the three palm anchors and a 21-point reference pose for inspection. These are geometry-derived estimates, not an extra perception model.
- `localToSource` matrices are column-major 4×4 transforms, with source OBJ units. They reconstruct the source pose from normalized geometry for the offline figure. Runtime placement will use live landmarks in X1.
- `hand.bin`: little-endian Float32 XYZ positions (4-byte aligned) and Uint16 indexed triangles (2-byte aligned), with byte offsets/counts in JSON. Normals are omitted to reduce payload size; compute smooth vertex normals once when creating the mode's geometry.
- Left hand is derived from the same data by reflecting **local Z**, reversing triangle winding and recalculating normals. This is an anatomical mesh operation, not a camera/stage X mirror. Do not reflect perception or stage X coordinates; view mirroring remains CSS-only.

The offline figure shows the reconstructed source pose on the left and each normalized long axis on the right. It is a data inspection figure, not an implemented X-Ray effect.

## Attribution

BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International

The model data has been simplified, combined where applicable, and realigned. [Database license](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
