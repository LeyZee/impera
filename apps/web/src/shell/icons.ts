import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Ban,
  Bell,
  Calendar,
  Camera,
  Check,
  ChartLine,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleFadingPlus,
  Clock,
  Copy,
  Crown,
  Download,
  Ellipsis,
  Euro,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Flame,
  Gift,
  Globe,
  Heart,
  HeartHandshake,
  CircleHelp,
  CircleSmall,
  Clapperboard,
  Image,
  Images,
  Inbox,
  Info,
  Leaf,
  Link,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Minus,
  Mic,
  Moon,
  Pencil,
  Phone,
  Plug,
  Plus,
  Radio,
  ReceiptText,
  RotateCcw,
  ScanEye,
  Search,
  Send,
  Settings,
  Shield,
  ShoppingBasket,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Tag,
  Trash2,
  TriangleAlert,
  Trophy,
  Undo2,
  Upload,
  UserPlus,
  Users,
  Video,
  Voicemail,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';

import { FlamingQuill, Laurels } from './drawn-icons';

/**
 * The one icon dictionary (Nuit pro, ADR 0179 ; docs/design/nuit-pro.md « Icônes »).
 * A meaning maps to one icon, and an icon serves one meaning: a screen never draws its own,
 * and never picks a Lucide glyph directly. A new meaning is added here, with its sentence.
 * The animated navigation gestures stay in `NavIcon` (validated by Charles). Two are drawn by Impera on Lucide's
 * grid (`drawn-icons.ts`), and are `LucideIcon`s like the rest.
 */
export const ICONS = {
  // Gestures
  next: ChevronRight, // go further, open a row
  back: ChevronLeft,
  expand: ChevronDown, // a disclosure, a menu
  add: Plus,
  less: Minus,
  close: X,
  edit: Pencil,
  remove: Trash2,
  copy: Copy,
  search: Search,
  filter: SlidersHorizontal,
  more: Ellipsis,
  retry: RotateCcw, // try again: never a refund
  download: Download,
  upload: Upload,
  openOutside: ExternalLink,
  link: Link, // a tracking link, a shared address
  signOut: LogOut,
  help: CircleHelp, // « Pas à pas »

  // States
  done: Check,
  ok: CircleCheck,
  urgent: CircleAlert,
  warning: TriangleAlert,
  info: Info,
  locked: Lock, // set by the code, you cannot change it: never « automatique »
  automatic: Zap, // runs by itself, can be switched off
  blocked: Ban,
  waiting: Clock, // a delay, a time of day
  unsaved: CircleSmall, // a change not saved yet (filled by its brick)

  // Figures
  chart: ChartLine, // opens its own chart
  basket: ShoppingBasket, // what a sale brings on average
  sales: ReceiptText, // how many sales
  firstPurchase: HeartHandshake, // a fan who buys for the first time
  newSubscriber: UserPlus,

  // Things
  lyah: Sparkles, // Lyah and anything the AI did, violet, everywhere
  reveal: Plug, // the Reveal connection, its reconnection
  money: Euro,
  refund: Undo2, // money given back: never « recommencer »
  record: Trophy, // a record, a trophy: one success colour
  favourite: Star, // a fan or a media kept aside, and nothing else
  whale: Crown, // a big spender
  hot: Flame, // a fan who is warm right now
  fans: Users,
  message: MessageCircle,
  inbox: Inbox,
  phone: Phone,
  photo: Image,
  video: Video, // a video media, a call with the camera
  film: Clapperboard, // a video to film for one fan: never a cam
  voice: Mic,
  voicemail: Voicemail, // a vocal left « après le bip »
  document: FileText,
  session: Images, // a photo session, kept together
  story: CircleFadingPlus, // gone in a day, the mark every network gives it
  gift: Gift, // offered, never sold
  forSale: Tag, // sold outside a script
  shoot: Camera, // she shoots, with nothing said of what comes out of it
  live: Radio, // on air, right now for everybody
  publish: Send, // a publication that goes out
  web: Globe, // her networks, outside Reveal
  place: MapPin, // a rendez-vous: somewhere to be
  personal: Leaf, // her own time
  calendar: Calendar,
  notifications: Bell,
  security: Shield,
  settings: Settings,
  shown: Eye,
  hidden: EyeOff,
  swap: ArrowLeftRight, // a shift handed to a colleague
  viewAs: ScanEye, // « Voir comme »: a member's screen read as he reads it, never anything else
  care: Heart,
  day: Sun,
  night: Moon,
  chatter: FlamingQuill, // a chatter's trade, on his avatar: he writes, and it burns
  manager: Laurels, // a manager's role, on his avatar: the laurels of the agency's logo
  up: ArrowUpRight,
  down: ArrowDownRight,
} as const satisfies Readonly<Record<string, LucideIcon>>;

export type IconName = keyof typeof ICONS;
