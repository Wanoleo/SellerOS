import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Ban,
  BarChart3,
  BatteryFull,
  Bell,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Clock,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  GitBranch,
  Globe2,
  Layers,
  LayoutGrid,
  Lock,
  LogOut,
  LucideIcon,
  Mail,
  MapPin,
  MessageCircle,
  MicOff,
  Package,
  Pencil,
  Play,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Signal,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  User,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react-native";
import React from "react";

export type AppIconName =
  | "globe"
  | "grid"
  | "package"
  | "mail"
  | "sliders"
  | "bell"
  | "map-pin"
  | "eye"
  | "eye-off"
  | "shield-check"
  | "search"
  | "bar-chart"
  | "arrow-right"
  | "arrow-left"
  | "arrow-up"
  | "chevron-right"
  | "chevron-left"
  | "check"
  | "check-circle"
  | "alert-triangle"
  | "alert-circle"
  | "x"
  | "lock"
  | "receipt"
  | "file-text"
  | "file-spreadsheet"
  | "message-circle"
  | "mic-off"
  | "layers"
  | "sparkles"
  | "clock"
  | "refresh"
  | "wifi-off"
  | "git-branch"
  | "log-out"
  | "flask"
  | "signal"
  | "wifi"
  | "battery"
  | "circle-dot"
  | "send"
  | "plus"
  | "users"
  | "user"
  | "edit"
  | "trash"
  | "upload"
  | "play"
  | "ban";

const ICON_MAP: Record<AppIconName, LucideIcon> = {
  globe: Globe2,
  grid: LayoutGrid,
  package: Package,
  mail: Mail,
  sliders: SlidersHorizontal,
  bell: Bell,
  "map-pin": MapPin,
  eye: Eye,
  "eye-off": EyeOff,
  "shield-check": ShieldCheck,
  search: Search,
  "bar-chart": BarChart3,
  "arrow-right": ArrowRight,
  "arrow-left": ArrowLeft,
  "arrow-up": ArrowUp,
  "chevron-right": ChevronRight,
  "chevron-left": ChevronLeft,
  check: Check,
  "check-circle": CheckCircle2,
  "alert-triangle": AlertTriangle,
  "alert-circle": AlertCircle,
  x: X,
  lock: Lock,
  receipt: ReceiptText,
  "file-text": FileText,
  "file-spreadsheet": FileSpreadsheet,
  "message-circle": MessageCircle,
  "mic-off": MicOff,
  layers: Layers,
  sparkles: Sparkles,
  clock: Clock,
  refresh: RefreshCw,
  "wifi-off": WifiOff,
  "git-branch": GitBranch,
  "log-out": LogOut,
  flask: FlaskConical,
  signal: Signal,
  wifi: Wifi,
  battery: BatteryFull,
  "circle-dot": CircleDot,
  send: Send,
  plus: Plus,
  users: Users,
  user: User,
  edit: Pencil,
  trash: Trash2,
  upload: Upload,
  play: Play,
  ban: Ban,
};

export function AppIcon({
  name,
  size = 18,
  color = "#0F1115",
  strokeWidth = 1.9,
}: {
  name: AppIconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  const IconComponent = ICON_MAP[name];
  return <IconComponent size={size} color={color} strokeWidth={strokeWidth} />;
}
