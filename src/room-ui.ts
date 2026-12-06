import type { GiftMetadata } from './gifts/types.ts';

/** Every image is a local export; interface text stays in DOM. */
export function icon(name: string, size = 24): string {
  return `<img class="ui-icon" style="--icon-size:${size}" src="/assets/icons/${name}.svg" width="${size}" height="${size}" alt="" aria-hidden="true">`;
}
function avatar(name: string, className = ''): string {
  return `<img class="avatar ${className}" src="/assets/avatars/room-${name}.png" alt="" loading="eager">`;
}
export function navigationMarkup(): string {
  const parts = [
    [7.58,9.78,4.84,23.11], [9.67,22.89,.66,6.51], [28.02,11.2,2.18,10.37],
    [30.61,13.73,1.63,7.72], [27.25,24.1,5.5,7.71], [44.33,12.05,9.41,33.73],
    [46.36,12.05,9.42,33.73], [45.34,12.05,9.42,33.73], [48.52,21.69,2.13,14.45],
    [67.58,10.6,4.84,22.65], [69.11,20.24,1.78,2.41], [71.9,3.31,1.65,7.83],
    [88.83,10.6,2.34,11.09], [87.86,24.34,4.28,8.55],
  ];
  return `<nav class="bottom-nav" aria-label="Main navigation placeholders">${icon('feed-mobile-tab-bar')}${parts.map(([x,y,w,h],i)=>`<img class="nav-part" src="/assets/icons/feed-vector${i || ''}.svg" alt="" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%">`).join('')}<span>Home</span><span>Friends</span><span>Inbox</span><span>Profile</span></nav>`;
}
export function feedMarkup(): string {
  return `<div class="feed-entry"><nav class="feed-tabs" aria-label="Feed navigation placeholders">${icon('feed-icon-live')}<span>Community</span><span>Local</span><span>Following</span><strong>For You</strong>${icon('feed-icon-search')}</nav>
    <div class="feed-bottom"><button type="button" class="watch-entry" data-enter>${icon('feed-icon-equalizer',16)}<span>Tap to watch LIVE</span></button>
    <section class="summary-card"><div>${icon('feed-icon-ai',13)}<span>Summary</span>${icon('feed-icon-close',16)}</div><p>The creator shares how viewers help them stay positive. Comment where you're from.</p></section>${navigationMarkup()}</div></div>`;
}
const comments = [
  {avatar: 'avatar', name: 'mark.jp', text: 'hi'},
  {avatar: 'avatar1', name: 'tmoneyboxing111', text: "That's such a good point, I never thought of it that way"},
  {avatar: 'avatar2', name: 'sdn98bg', text: 'hi'},
] as const;
export function commentMarkup(index: number, fresh = false): string {
  const item = comments[index % comments.length]!;
  return `<div class="comment-row${fresh ? ' comment-new' : ''}">${avatar(item.avatar)}<div><span>${item.name}</span><p>${item.text}</p></div></div>`;
}
export function roomMarkup(host: boolean): string {
  return `<div class="live-room">
    <div class="room-top" data-gift-obstacle="header"><div class="room-profile">${avatar('host-avatar')}<div><strong>mina.daily</strong><span>${icon('room-icon-heart-filled',11)}41.4K</span></div>${host ? '' : '<button class="follow-placeholder" type="button" aria-disabled="true">+ Follow</button>'}</div>
    <div class="room-audience"><span class="mini-avatars">${avatar('viewer-avatar1')}${avatar('viewer-avatar2')}</span><span class="viewer-count">192</span><button type="button" class="more-placeholder" aria-label="More options placeholder" aria-disabled="true">${icon('room-icon-chevron-down',16)}</button>${host ? '<button type="button" class="end-live" data-end disabled>End</button>' : `<button type="button" class="room-close" data-leave aria-label="Leave live room">${icon('room-icon-close',18)}</button>`}</div></div>
    <div class="room-badges" data-gift-obstacle="badges"><span>${icon('room-gift-sparkle',14)}Weekly ranking No. 87</span><span>${icon('room-icon-heart-filled1',14)}19/35</span><button class="room-like" type="button" data-like="${host ? 'mobile' : 'audience'}" aria-label="${host ? 'Simulate viewer like' : 'Like the mirror'}" hidden>${icon('room-icon-heart-filled',14)}<span data-mirror-likes>0</span></button></div>
    <div class="gift-mode-prompt" data-gift-obstacle="prompt" role="status" data-gift-mode hidden><span data-gift-prompt></span><strong data-gift-intro-title></strong><small data-gift-queue></small></div>
    <div class="gift-notice" data-gift-obstacle="gift-receipt" role="status" hidden><img class="gift-notice-art" src="/assets/icons/room-icon-gift-filled.svg" alt="" data-notice-icon><span class="gift-notice-text" data-notice-text></span><span class="gift-notice-end" aria-hidden="true">${icon('room-icon-gift-filled',20)}</span></div>
    ${host ? '<div class="camera-guide" data-camera-guide><button type="button" data-start-camera>Tap to go LIVE</button><span>Camera only. No microphone.</span></div>' : ''}
    <div class="room-comments" data-gift-obstacle="comments"><div class="comment-list" data-comments>${comments.map((_,i)=>commentMarkup(i)).join('')}</div><div class="system-message">${icon('room-icon-heart-outline',32)}<span>alphaaa liked the LIVE</span></div></div>
    <div data-gift-obstacle="toolbar" class="room-bottom ${host ? 'host-bottom' : ''}"><label class="comment-placeholder"><input aria-label="Comment placeholder" placeholder="Type..." readonly><button type="button" class="emoji-placeholder" aria-label="Emoji placeholder" aria-disabled="true">${icon('room-icon-emoji-filled',28)}</button></label><span class="tool-placeholder" aria-label="Multi guest placeholder">${icon('room-icon-multi-guest',32)}</span><span class="tool-placeholder" aria-label="Coins placeholder">${icon('room-icon-coin-offer',32)}</span><button type="button" class="gift-trigger" data-open-gifts="${host ? 'mobile' : 'audience'}" aria-label="${host ? 'Simulate viewer gift' : 'Open audience gifts'}" aria-haspopup="dialog" aria-controls="gift-dialog">${icon('room-icon-gift-filled',32)}</button><span class="tool-placeholder" aria-label="Share placeholder">${icon('room-icon-share-filled',32)}</span></div>
    ${host ? '<span class="simulate-label">Simulate viewer gift</span><div class="host-tools-label">Host tools</div>' : ''}
    </div>`;
}
export function giftPanelMarkup(gifts: readonly GiftMetadata[]): string {
  return `<dialog class="gift-dialog" id="gift-dialog" aria-labelledby="gift-dialog-title"><div class="gift-goal" aria-hidden="true">0/30 ${icon('panel-icon-gem',22)}</div><section class="gift-sheet"><header class="gift-rewards"><span class="reward-avatar">${icon('panel-ellipse',30)}<small>0</small></span><span>Send a gift to activate your level and rewards</span><button type="button" id="close-gifts" aria-label="Close gifts">${icon('panel-icon-chevron-right',18)}</button></header><h2 class="sr-only" id="gift-dialog-title">Gifts</h2><div class="gift-grid">${gifts.map(gift=>`<div class="gift-tile" data-tile="${gift.id}"><button type="button" class="gift-select" data-select-gift="${gift.id}" aria-label="Select ${gift.name}" aria-pressed="false"><img class="gift-art" src="${gift.icon}" alt="" width="56" height="56">${gift.isAr ? '<span class="ar-badge">AR</span>' : ''}<span class="gift-name">${gift.name}</span><span class="gift-price" data-gift-price>${gift.interaction ? '<span class="interaction-tag">Interaction</span>' : `${icon('panel-icon-coin',14)}${gift.price}`}</span></button><button class="gift-send" type="button" data-send-gift="${gift.id}" aria-label="Send ${gift.name}" hidden>Send</button></div>`).join('')}</div><footer class="gift-footer"><span class="gift-tab-active">Gifts ${icon('panel-icon-chevron-down',14)}</span><span>Songs</span><span>Interactive</span><button type="button" class="recharge-placeholder" aria-disabled="true" aria-label="Recharge placeholder">${icon('panel-icon-coin',18)}Recharge ${icon('panel-icon-chevron-right',14)}</button></footer><div class="home-indicator" aria-hidden="true"></div></section></dialog>`;
}
