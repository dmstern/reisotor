import {
  IconArrowLeft,
  IconBell,
  IconBellFilled,
  IconMail,
  IconMailFilled,
  IconPencil,
  IconPencilFilled,
  IconPencilPlus,
  IconTrash,
  IconTrashFilled,
  IconX,
  IconCalendarEvent,
  IconCalendarEventFilled,
  IconBeach,
  IconRefresh,
  IconRepeat,
  IconRotateClockwise2,
  IconSearch,
  IconAdjustments,
  IconAdjustmentsFilled,
  IconPlayerRecord,
  IconPlayerRecordFilled,
  IconPlayerStop,
  IconPlayerStopFilled,
  IconHistory,
  IconClock,
  IconClockFilled,
  IconCircleCheck,
  IconCircleCheckFilled,
  IconShieldCheck,
  IconShieldCheckFilled,
  IconLock,
  IconLockFilled,
  IconLockOpen,
  IconKey,
  IconKeyFilled,
  IconUsersGroup,
  IconFolders,
  IconFoldersFilled,
  IconArrowsSort,
  IconSortAscendingLetters,
  IconHeart,
  IconHeartFilled,
  IconCompass,
  IconCompassFilled,
  IconBinoculars,
  IconBinocularsFilled,
  IconDownload,
  IconDownloadFilled,
  IconBroadcast,
  IconFilter,
  IconFilterFilled,
  IconArrowsMaximize,
  IconMaximize,
  IconMinimize,
  IconMinus,
  IconCurrentLocation,
  IconCurrentLocationFilled,
  IconBan,
  IconInfinity,
  IconPaperclip,
  IconPlus,
  IconPlusFilled,
  IconDeviceFloppy,
  IconDeviceFloppyFilled,
  IconWifiOff,
  IconPlayerPause,
  IconPlayerPauseFilled,
  IconHourglass,
  IconHourglassFilled,
  IconRuler2,
  IconPlayerPlay,
  IconPlayerPlayFilled,
  IconSparkles,
  IconSparkle2,
  IconAlertTriangle,
  IconAlertTriangleFilled,
  IconArrowsExchange,
  IconDroplet,
  IconDropletFilled,
  IconWorld,
  IconSun,
  IconSunFilled,
  IconHome,
  IconHomeFilled,
  IconSquare,
  IconLuggage,
  IconArmchair,
  IconEye,
  IconEyeFilled,
  IconEyeKey,
  IconEyeOff,
  IconEyeShare,
  IconListCheck,
  IconListNumbers,
  IconBrandApple,
  IconBrandGoogleMaps,
  IconBrandGoogle,
  IconBrandAndroid,
  IconCircleFilled,
  IconStar,
  IconStarFilled,
  IconLogout,
  IconUpload,
  IconMessageCircle,
  IconMessageCircleFilled,
  IconArrowBackUp,
  IconArrowRight,
  IconChevronLeft,
  IconChevronRight,
  IconChevronDown,
  IconChevronUp,
  IconFoldDown,
  IconFoldUp,
  IconInfoCircle,
  IconInfoCircleFilled,
  IconDeviceMobile,
  IconDeviceMobileFilled,
  IconShare,
  IconDotsVertical,
  IconSend,
  IconSendFilled,
  IconMap,
  IconMapPinShare,
  IconMoneybag,
  IconMoneybagEdit,
  IconMoneybagMinus,
  IconMoneybagPlus,
  IconCashMove,
  IconCashBanknoteMoveBack,
  IconCashBanknoteMinus,
  IconCashCoin,
  IconCashBanknoteEdit,
  IconCashEdit,
  IconCalendarPlus,
  IconFilePlus,
  IconCashBanknotePlus,
  IconUserPlus,
  IconCategoryPlus,
  IconMapPinExclamation,
  IconMapPinPlus,
  IconMapPlus,
  IconShoppingCartPlus,
  IconClipboardPlus,
  IconClipboardPlusFilled,
  IconPhotoPlus,
  IconCopy,
  IconCheck,
  IconExternalLink,
  IconLink,
  IconGripVertical,
  IconTable,
  IconRowInsertTop,
  IconRowInsertBottom,
  IconRowRemove,
  IconColumnInsertLeft,
  IconColumnInsertRight,
  IconColumnRemove,
  IconTableRow,
  IconLayoutGrid,
  IconLayoutList,
  IconLeaf,
  IconLeafFilled,
  IconAccessible,
  IconAccessibleFilled,
  IconTag,
  IconTagFilled,
} from '@tabler/icons-vue';
import type { IconDef } from './icon';

// Konzept-Icons für wiederkehrende Aktions-/Status-Glyphen (Buttons, Toggle-Beschriftungen,
// Status-Badges) - analog zu utils/formFieldIcons.ts, nur für "group: 'actions'" statt
// Formularfeld-Labels. Ein Konzept-Icon pro Zeile, auch wenn mehrere App-Bereiche dasselbe
// Tabler-Icon nutzen (z. B. 'vacation' hier und spotCategory.ts's "Strand" - bewusst getrennt
// gehalten, weil ein Button-Aktion-Konzept und eine Spot-Kategorie unterschiedliche Dinge sind,
// auch wenn sie zufällig gleich aussehen).
export type ActionIconKey =
  | 'edit'
  | 'delete'
  | 'close'
  | 'today'
  | 'vacation'
  | 'refresh'
  | 'onward'
  | 'search'
  | 'filterSettings'
  | 'recordStart'
  | 'recordStop'
  | 'history'
  | 'duration'
  | 'done'
  | 'key'
  | 'lock'
  | 'unlock'
  | 'private'
  | 'shared'
  | 'group'
  | 'sort'
  | 'sortAlpha'
  | 'sortLikes'
  | 'orientationNorth'
  | 'orientationHeading'
  | 'download'
  | 'shareLocation'
  | 'filter'
  | 'fitAll'
  | 'myLocation'
  | 'maximize'
  | 'minimize'
  | 'minus'
  | 'off'
  | 'forever'
  | 'attachment'
  | 'add'
  | 'save'
  | 'offline'
  | 'pause'
  | 'liked'
  | 'unliked'
  | 'pending'
  | 'syncPending'
  | 'distance'
  | 'play'
  | 'warning'
  | 'currency'
  | 'rain'
  | 'region'
  | 'sun'
  | 'home'
  | 'notDone'
  | 'notifications'
  | 'luggage'
  | 'seat'
  | 'show'
  | 'hide'
  | 'guestVisible'
  | 'guestHidden'
  | 'showPassword'
  | 'hidePassword'
  | 'order'
  | 'apple'
  | 'googleMaps'
  | 'openStreetMap'
  | 'deviceMobile'
  | 'comment'
  | 'commentFilled'
  | 'restore'
  | 'tag'
  | 'googleCalendar'
  | 'android'
  | 'priorityDot'
  | 'recommended'
  | 'logout'
  | 'upload'
  | 'scrollLeft'
  | 'scrollRight'
  | 'arrowLeft'
  | 'arrowRight'
  | 'chevronDown'
  | 'chevronUp'
  | 'foldDown'
  | 'foldUp'
  | 'info'
  | 'installApp'
  | 'sparkles'
  | 'sparkle2'
  | 'share'
  | 'browserMenu'
  | 'send'
  | 'mapsApp'
  | 'write'
  | 'moneybag'
  | 'moneybagEdit'
  | 'moneybagMinus'
  | 'moneybagPlus'
  | 'cashMove'
  | 'cashBanknoteMoveBack'
  | 'cashBanknoteMinus'
  | 'cashCoin'
  | 'cashBanknoteEdit'
  | 'cashEdit'
  | 'calendarPlus'
  | 'filePlus'
  | 'cashBanknotePlus'
  | 'userPlus'
  | 'categoryPlus'
  | 'mapPinExclamation'
  | 'mapPinPlus'
  | 'mapPlus'
  | 'shoppingCartPlus'
  | 'clipboardPlus'
  | 'photoPlus'
  | 'copy'
  | 'check'
  | 'checklist'
  | 'table'
  | 'rowInsertTop'
  | 'rowInsertBottom'
  | 'rowRemove'
  | 'columnInsertLeft'
  | 'columnInsertRight'
  | 'columnRemove'
  | 'tableHeader'
  | 'shieldCheck'
  | 'mail'
  | 'externalLink'
  | 'link'
  | 'dragHandle'
  | 'viewCards'
  | 'viewList'
  | 'vegan'
  | 'wheelchair';

export const ACTION_ICONS: Record<ActionIconKey, IconDef> = {
  edit: { id: 'pencil', emoji: '✏️', outline: IconPencil, filled: IconPencilFilled },
  delete: { id: 'trash', emoji: '🗑️', outline: IconTrash, filled: IconTrashFilled },
  close: { id: 'x', emoji: '✕', outline: IconX },
  today: {
    id: 'calendar-event',
    emoji: '📍',
    outline: IconCalendarEvent,
    filled: IconCalendarEventFilled,
  },
  vacation: { id: 'beach', emoji: '🏖️', outline: IconBeach },
  refresh: { id: 'refresh', emoji: '🔄', outline: IconRefresh },
  onward: { id: 'repeat', emoji: '🔄', outline: IconRepeat },
  search: { id: 'search', emoji: '🔍', outline: IconSearch },
  tag: { id: 'tag', emoji: '🏷️', outline: IconTag, filled: IconTagFilled },
  filterSettings: {
    id: 'adjustments',
    emoji: '⚙️',
    outline: IconAdjustments,
    filled: IconAdjustmentsFilled,
  },
  recordStart: {
    id: 'player-record',
    emoji: '⏺️',
    outline: IconPlayerRecord,
    filled: IconPlayerRecordFilled,
  },
  recordStop: {
    id: 'player-stop',
    emoji: '⏹️',
    outline: IconPlayerStop,
    filled: IconPlayerStopFilled,
  },
  history: { id: 'history', emoji: '🧭', outline: IconHistory },
  duration: { id: 'clock', emoji: '⏱️', outline: IconClock, filled: IconClockFilled },
  done: {
    id: 'circle-check',
    emoji: '✅',
    outline: IconCircleCheck,
    filled: IconCircleCheckFilled,
  },
  key: { id: 'key', emoji: '🔑', outline: IconKey, filled: IconKeyFilled },
  lock: { id: 'lock', emoji: '🔒', outline: IconLock, filled: IconLockFilled },
  unlock: { id: 'lock-open', emoji: '🔓', outline: IconLockOpen },
  private: { id: 'lock', emoji: '🔒', outline: IconLock, filled: IconLockFilled },
  shared: { id: 'users-group', emoji: '🤝', outline: IconUsersGroup },
  group: { id: 'folders', emoji: '🗂️', outline: IconFolders, filled: IconFoldersFilled },
  sort: { id: 'arrows-sort', emoji: '🔀', outline: IconArrowsSort },
  sortAlpha: { id: 'sort-ascending-letters', emoji: '🔤', outline: IconSortAscendingLetters },
  sortLikes: { id: 'heart', emoji: '❤️', outline: IconHeart, filled: IconHeartFilled },
  orientationNorth: { id: 'compass', emoji: '🧭', outline: IconCompass, filled: IconCompassFilled },
  orientationHeading: {
    id: 'binoculars',
    emoji: '🔭',
    outline: IconBinoculars,
    filled: IconBinocularsFilled,
  },
  download: { id: 'download', emoji: '⬇️', outline: IconDownload, filled: IconDownloadFilled },
  shareLocation: { id: 'broadcast', emoji: '📡', outline: IconBroadcast },
  filter: { id: 'filter', emoji: '🔎', outline: IconFilter, filled: IconFilterFilled },
  fitAll: { id: 'arrows-maximize', emoji: '🔍', outline: IconArrowsMaximize },
  myLocation: {
    id: 'current-location',
    emoji: '📍',
    outline: IconCurrentLocation,
    filled: IconCurrentLocationFilled,
  },
  maximize: { id: 'maximize', emoji: '⛶', outline: IconMaximize },
  minimize: { id: 'minimize', emoji: '🗗', outline: IconMinimize },
  minus: { id: 'minus', emoji: '−', outline: IconMinus },
  off: { id: 'ban', emoji: '🚫', outline: IconBan },
  forever: { id: 'infinity', emoji: '♾️', outline: IconInfinity },
  attachment: { id: 'paperclip', emoji: '📎', outline: IconPaperclip },
  add: { id: 'plus', emoji: '➕', outline: IconPlus, filled: IconPlusFilled },
  save: {
    id: 'device-floppy',
    emoji: '💾',
    outline: IconDeviceFloppy,
    filled: IconDeviceFloppyFilled,
  },
  offline: { id: 'wifi-off', emoji: '📴', outline: IconWifiOff },
  pause: {
    id: 'player-pause',
    emoji: '⏸️',
    outline: IconPlayerPause,
    filled: IconPlayerPauseFilled,
  },
  // liked/unliked zeigen bewusst IMMER dieselbe Variante (gefüllt bzw. Outline) unabhängig von der
  // globalen Outline/Gefüllt-Einstellung - das gefüllte Herz IST hier der "geliked"-Status selbst,
  // kein rein optischer Stil (siehe LikeButton.vue).
  liked: { id: 'heart-filled', emoji: '❤️', outline: IconHeartFilled, filled: IconHeartFilled },
  unliked: { id: 'heart', emoji: '🤍', outline: IconHeart, filled: IconHeart },
  pending: { id: 'hourglass', emoji: '⏳', outline: IconHourglass, filled: IconHourglassFilled },
  syncPending: { id: 'rotate-clockwise-2', emoji: '🔄', outline: IconRotateClockwise2 },
  distance: { id: 'ruler-2', emoji: '📏', outline: IconRuler2 },
  play: { id: 'player-play', emoji: '▶️', outline: IconPlayerPlay, filled: IconPlayerPlayFilled },
  warning: {
    id: 'alert-triangle',
    emoji: '⚠️',
    outline: IconAlertTriangle,
    filled: IconAlertTriangleFilled,
  },
  shieldCheck: {
    id: 'shield-check',
    emoji: '🛡️',
    outline: IconShieldCheck,
    filled: IconShieldCheckFilled,
  },
  currency: { id: 'arrows-exchange', emoji: '💱', outline: IconArrowsExchange },
  rain: { id: 'droplet', emoji: '💧', outline: IconDroplet, filled: IconDropletFilled },
  region: { id: 'world', emoji: '🌍', outline: IconWorld },
  sun: { id: 'sun', emoji: '☀️', outline: IconSun, filled: IconSunFilled },
  home: { id: 'home', emoji: '🏠', outline: IconHome, filled: IconHomeFilled },
  notDone: { id: 'square', emoji: '⬜️', outline: IconSquare },
  notifications: { id: 'bell', emoji: '🔔', outline: IconBell, filled: IconBellFilled },
  luggage: { id: 'luggage', emoji: '🧳', outline: IconLuggage },
  seat: { id: 'armchair', emoji: '💺', outline: IconArmchair },
  show: { id: 'eye', emoji: '👁️', outline: IconEye, filled: IconEyeFilled },
  hide: { id: 'eye-off', emoji: '🙈', outline: IconEyeOff },
  guestVisible: { id: 'eye-share', emoji: '👁️', outline: IconEyeShare },
  guestHidden: { id: 'eye-key', emoji: '🔐', outline: IconEyeKey },
  showPassword: { id: 'eye', emoji: '👁️', outline: IconEye, filled: IconEyeFilled },
  hidePassword: { id: 'eye-off', emoji: '🙈', outline: IconEyeOff },
  order: { id: 'list-numbers', emoji: '📋', outline: IconListNumbers },
  apple: { id: 'brand-apple', emoji: '🍎', outline: IconBrandApple },
  googleMaps: { id: 'brand-google-maps', emoji: '🗺️', outline: IconBrandGoogleMaps },
  openStreetMap: { id: 'map', emoji: '🗺️', outline: IconMap },
  deviceMobile: {
    id: 'device-mobile',
    emoji: '📱',
    outline: IconDeviceMobile,
    filled: IconDeviceMobileFilled,
  },
  googleCalendar: { id: 'brand-google', emoji: '📆', outline: IconBrandGoogle },
  android: { id: 'brand-android', emoji: '🤖', outline: IconBrandAndroid },
  comment: {
    id: 'message-circle',
    emoji: '💬',
    outline: IconMessageCircle,
    filled: IconMessageCircleFilled,
  },
  commentFilled: {
    id: 'message-circle-filled',
    emoji: '💬',
    outline: IconMessageCircleFilled,
    filled: IconMessageCircleFilled,
  },
  restore: { id: 'arrow-back-up', emoji: '↩️', outline: IconArrowBackUp },
  // Emoji-Variante bleibt ungenutzt (immer per :color eingefärbt, siehe TodoView.vue) - trotzdem
  // gesetzt, damit IconDef vollständig bleibt.
  priorityDot: {
    id: 'circle-filled',
    emoji: '🔴',
    outline: IconCircleFilled,
    filled: IconCircleFilled,
  },
  recommended: { id: 'star', emoji: '⭐', outline: IconStar, filled: IconStarFilled },
  logout: { id: 'logout', emoji: '🚪', outline: IconLogout },
  upload: { id: 'upload', emoji: '⬆️', outline: IconUpload },
  scrollLeft: { id: 'chevron-left', emoji: '◀️', outline: IconChevronLeft },
  scrollRight: { id: 'chevron-right', emoji: '▶️', outline: IconChevronRight },
  arrowLeft: { id: 'arrow-left', emoji: '⬅️', outline: IconArrowLeft },
  arrowRight: { id: 'arrow-right', emoji: '➡️', outline: IconArrowRight },
  // Ein Chevron statt getrennter Auf-/Zu-/Rechts-Glyphen für alle Auf-/Zuklapp-Umschalter im Code
  // (Picker-Umschalter, Dropdown-Pfeile, Sortierrichtung, Verschieben-Buttons) - Ausrichtung per
  // CSS-Rotation an der jeweiligen Aufrufstelle statt separater Icon-Varianten pro Winkel.
  chevronDown: { id: 'chevron-down', emoji: '🔽', outline: IconChevronDown },
  chevronUp: { id: 'chevron-up', emoji: '🔼', outline: IconChevronUp },
  foldDown: { id: 'fold-down', emoji: '🔽', outline: IconFoldDown },
  foldUp: { id: 'fold-up', emoji: '🔼', outline: IconFoldUp },
  info: { id: 'info-circle', emoji: 'ℹ️', outline: IconInfoCircle, filled: IconInfoCircleFilled },
  installApp: { id: 'device-mobile', emoji: '📲', outline: IconDeviceMobile },
  sparkles: { id: 'sparkles', emoji: '✨', outline: IconSparkles },
  sparkle2: { id: 'sparkle-2', emoji: '✦', outline: IconSparkle2 },
  share: { id: 'share', emoji: '⬆️', outline: IconShare },
  browserMenu: { id: 'dots-vertical', emoji: '⋮', outline: IconDotsVertical },
  send: { id: 'send', emoji: '✈️', outline: IconSend, filled: IconSendFilled },
  mapsApp: { id: 'map-pin-share', emoji: '📍', outline: IconMapPinShare },
  write: { id: 'pencil-plus', emoji: '✍️', outline: IconPencilPlus },
  moneybag: { id: 'moneybag', emoji: '💰', outline: IconMoneybag },
  moneybagEdit: { id: 'moneybag-edit', emoji: '✏️', outline: IconMoneybagEdit },
  moneybagMinus: { id: 'moneybag-minus', emoji: '💸', outline: IconMoneybagMinus },
  moneybagPlus: { id: 'moneybag-plus', emoji: '💰', outline: IconMoneybagPlus },
  cashMove: { id: 'cash-move', emoji: '💸', outline: IconCashMove },
  cashBanknoteMoveBack: {
    id: 'cash-banknote-move-back',
    emoji: '💵',
    outline: IconCashBanknoteMoveBack,
  },
  cashBanknoteMinus: {
    id: 'cash-banknote-minus',
    emoji: '💸',
    outline: IconCashBanknoteMinus,
  },
  cashCoin: { id: 'cash-coin', emoji: '🪙', outline: IconCashCoin },
  cashBanknoteEdit: {
    id: 'cash-banknote-edit',
    emoji: '✏️',
    outline: IconCashBanknoteEdit,
  },
  cashEdit: {
    id: 'cash-edit',
    emoji: '✏️',
    outline: IconCashEdit,
  },
  calendarPlus: {
    id: 'calendar-plus',
    emoji: '📅',
    outline: IconCalendarPlus,
  },
  filePlus: {
    id: 'file-plus',
    emoji: '📄',
    outline: IconFilePlus,
  },
  cashBanknotePlus: {
    id: 'cash-banknote-plus',
    emoji: '💵',
    outline: IconCashBanknotePlus,
  },
  userPlus: {
    id: 'user-plus',
    emoji: '👤',
    outline: IconUserPlus,
  },
  categoryPlus: {
    id: 'category-plus',
    emoji: '🏷️',
    outline: IconCategoryPlus,
  },
  mapPinExclamation: {
    id: 'map-pin-exclamation',
    emoji: '📍',
    outline: IconMapPinExclamation,
  },
  mapPinPlus: {
    id: 'map-pin-plus',
    emoji: '📍',
    outline: IconMapPinPlus,
  },
  mapPlus: {
    id: 'map-plus',
    emoji: '🗺️',
    outline: IconMapPlus,
  },
  shoppingCartPlus: {
    id: 'shopping-cart-plus',
    emoji: '🛒',
    outline: IconShoppingCartPlus,
  },
  clipboardPlus: {
    id: 'clipboard-plus',
    emoji: '📋',
    outline: IconClipboardPlus,
    filled: IconClipboardPlusFilled,
  },
  photoPlus: {
    id: 'photo-plus',
    emoji: '🖼️',
    outline: IconPhotoPlus,
  },
  copy: {
    id: 'copy',
    emoji: '📋',
    outline: IconCopy,
  },
  check: {
    id: 'check',
    emoji: '✓',
    outline: IconCheck,
  },
  checklist: {
    id: 'list-check',
    emoji: '☑️',
    outline: IconListCheck,
  },
  table: {
    id: 'table',
    emoji: '▦',
    outline: IconTable,
  },
  rowInsertTop: {
    id: 'row-insert-top',
    emoji: '⬆',
    outline: IconRowInsertTop,
  },
  rowInsertBottom: {
    id: 'row-insert-bottom',
    emoji: '⬇',
    outline: IconRowInsertBottom,
  },
  rowRemove: {
    id: 'row-remove',
    emoji: '✕',
    outline: IconRowRemove,
  },
  columnInsertLeft: {
    id: 'column-insert-left',
    emoji: '⬅',
    outline: IconColumnInsertLeft,
  },
  columnInsertRight: {
    id: 'column-insert-right',
    emoji: '➡',
    outline: IconColumnInsertRight,
  },
  columnRemove: {
    id: 'column-remove',
    emoji: '✕',
    outline: IconColumnRemove,
  },
  tableHeader: {
    id: 'table-row',
    emoji: '▤',
    outline: IconTableRow,
  },
  mail: {
    id: 'mail',
    emoji: '✉️',
    outline: IconMail,
    filled: IconMailFilled,
  },
  externalLink: {
    id: 'external-link',
    emoji: '↗',
    outline: IconExternalLink,
  },
  link: {
    id: 'link',
    emoji: '🔗',
    outline: IconLink,
  },
  dragHandle: {
    id: 'grip-vertical',
    emoji: '⋮',
    outline: IconGripVertical,
  },
  viewCards: {
    id: 'layout-grid',
    emoji: '▦',
    outline: IconLayoutGrid,
  },
  viewList: {
    id: 'layout-list',
    emoji: '☰',
    outline: IconLayoutList,
  },
  vegan: {
    id: 'leaf',
    emoji: '🌱',
    outline: IconLeaf,
    filled: IconLeafFilled,
  },
  wheelchair: {
    id: 'accessible',
    emoji: '♿',
    outline: IconAccessible,
    filled: IconAccessibleFilled,
  },
};
