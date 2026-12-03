/** Replace artwork and metadata here; no gift gameplay is implemented. */
export interface Gift {
  readonly id: string;
  readonly name: string;
  readonly price: number;
  readonly icon: string;
  readonly isAr: boolean;
  readonly interaction?: boolean;
}
export const GIFTS: readonly Gift[] = [
  {id: 'emoji-burst', name: 'Emoji burst', price: 1, icon: '/assets/icons/panel-gift-icon.svg', isAr: true},
  {id: 'fuming', name: 'Fuming', price: 99, icon: '/assets/icons/panel-gift-icon1.svg', isAr: true},
  {id: 'lash-boost', name: 'Lash boost', price: 5, icon: '/assets/icons/panel-gift-icon2.svg', isAr: true},
  {id: 'freeze-frame', name: 'Freeze frame', price: 30, icon: '/assets/icons/panel-gift-icon3.svg', isAr: true},
  {id: 'rose', name: 'Rose', price: 1, icon: '/assets/icons/panel-gift-rose.svg', isAr: false},
  {id: 'heart', name: 'Heart', price: 5, icon: '/assets/icons/panel-gift-icon4.svg', isAr: false},
  {id: 'sparkle', name: 'Sparkle', price: 10, icon: '/assets/icons/panel-gift-icon5.svg', isAr: false},
  {id: 'crown', name: 'Crown', price: 299, icon: '/assets/icons/panel-gift-icon6.svg', isAr: false},
  {id: 'treasure-box', name: 'Treasure box', price: 0, icon: '/assets/icons/panel-gift-icon7.svg', isAr: false, interaction: true},
  {id: 'balloon', name: 'Balloon', price: 20, icon: '/assets/icons/panel-gift-icon8.svg', isAr: false},
  {id: 'diamond', name: 'Diamond', price: 500, icon: '/assets/icons/panel-gift-icon9.svg', isAr: false},
  {id: 'rocket', name: 'Rocket', price: 1800, icon: '/assets/icons/panel-gift-icon10.svg', isAr: false},
];
