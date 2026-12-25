import type { ComponentType } from 'react';
import {
  ArchiveIcon,
  ArrowClockwiseIcon,
  ArrowCounterClockwiseIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowSquareOutIcon,
  ArrowUpIcon,
  ArrowsDownUpIcon,
  AtomIcon,
  BookOpenIcon,
  BooksIcon,
  BrainIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
  ChartBarIcon,
  ChartLineUpIcon,
  CheckCircleIcon,
  CheckIcon,
  CheckSquareIcon,
  ClockCountdownIcon,
  CloudIcon,
  CodeIcon,
  CommandIcon,
  CopyIcon,
  CpuIcon,
  DatabaseIcon,
  DnaIcon,
  DotsSixVerticalIcon,
  DotsThreeVerticalIcon,
  DownloadSimpleIcon,
  ExamIcon,
  EyeIcon,
  EyeSlashIcon,
  FileCodeIcon,
  FlagIcon,
  FlameIcon,
  FlaskIcon,
  FloppyDiskIcon,
  FolderOpenIcon,
  FunnelIcon,
  GearSixIcon,
  GitMergeIcon,
  GithubLogoIcon,
  GlobeIcon,
  GraduationCapIcon,
  HardDrivesIcon,
  InfoIcon,
  KeyboardIcon,
  LightbulbIcon,
  LightningIcon,
  ListIcon,
  LockKeyIcon,
  MagnifyingGlassIcon,
  MathOperationsIcon,
  MoonIcon,
  NetworkIcon,
  PaletteIcon,
  PencilSimpleIcon,
  PlayIcon,
  PlusIcon,
  PushPinIcon,
  QuestionIcon,
  RobotIcon,
  ScalesIcon,
  ScissorsIcon,
  ShieldCheckIcon,
  ShuffleIcon,
  SidebarSimpleIcon,
  SlidersHorizontalIcon,
  SparkleIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
  SquaresFourIcon,
  StackIcon,
  StackSimpleIcon,
  StarIcon,
  StethoscopeIcon,
  SunIcon,
  TargetIcon,
  TerminalWindowIcon,
  TranslateIcon,
  TrashIcon,
  TrayIcon,
  TrophyIcon,
  UploadSimpleIcon,
  WarningCircleIcon,
  WarningIcon,
  XIcon,
  type IconProps as PhosphorIconProps,
} from '@phosphor-icons/react';
import { cn } from '@/engine/theme';

export type AppIconProps = Omit<PhosphorIconProps, 'weight'> & {
  size?: number;
  className?: string;
};

function withLightWeight(
  Component: ComponentType<PhosphorIconProps>,
  displayName: string
) {
  function LightIcon({ size = 18, className, ...rest }: AppIconProps) {
    return (
      <Component
        size={size}
        weight="light"
        aria-hidden="true"
        className={cn('shrink-0', className)}
        {...rest}
      />
    );
  }
  LightIcon.displayName = displayName;
  return LightIcon;
}

export const IconArchive = withLightWeight(ArchiveIcon, 'IconArchive');
export const IconArrowDown = withLightWeight(ArrowDownIcon, 'IconArrowDown');
export const IconArrowLeft = withLightWeight(ArrowLeftIcon, 'IconArrowLeft');
export const IconArrowRight = withLightWeight(ArrowRightIcon, 'IconArrowRight');
export const IconArrowUp = withLightWeight(ArrowUpIcon, 'IconArrowUp');
export const IconAtom = withLightWeight(AtomIcon, 'IconAtom');
export const IconBook = withLightWeight(BookOpenIcon, 'IconBook');
export const IconBooks = withLightWeight(BooksIcon, 'IconBooks');
export const IconBrain = withLightWeight(BrainIcon, 'IconBrain');
export const IconCalendar = withLightWeight(CalendarBlankIcon, 'IconCalendar');
export const IconCaretDown = withLightWeight(CaretDownIcon, 'IconCaretDown');
export const IconCaretLeft = withLightWeight(CaretLeftIcon, 'IconCaretLeft');
export const IconCaretRight = withLightWeight(CaretRightIcon, 'IconCaretRight');
export const IconChartBar = withLightWeight(ChartBarIcon, 'IconChartBar');
export const IconChartLine = withLightWeight(ChartLineUpIcon, 'IconChartLine');
export const IconCheck = withLightWeight(CheckIcon, 'IconCheck');
export const IconCheckCircle = withLightWeight(CheckCircleIcon, 'IconCheckCircle');
export const IconCheckSquare = withLightWeight(CheckSquareIcon, 'IconCheckSquare');
export const IconClock = withLightWeight(ClockCountdownIcon, 'IconClock');
export const IconClose = withLightWeight(XIcon, 'IconClose');
export const IconCloud = withLightWeight(CloudIcon, 'IconCloud');
export const IconCode = withLightWeight(CodeIcon, 'IconCode');
export const IconCommand = withLightWeight(CommandIcon, 'IconCommand');
export const IconCopy = withLightWeight(CopyIcon, 'IconCopy');
export const IconCpu = withLightWeight(CpuIcon, 'IconCpu');
export const IconDatabase = withLightWeight(DatabaseIcon, 'IconDatabase');
export const IconDna = withLightWeight(DnaIcon, 'IconDna');
export const IconDotsMore = withLightWeight(DotsThreeVerticalIcon, 'IconDotsMore');
export const IconDownload = withLightWeight(DownloadSimpleIcon, 'IconDownload');
export const IconDragHandle = withLightWeight(DotsSixVerticalIcon, 'IconDragHandle');
export const IconEdit = withLightWeight(PencilSimpleIcon, 'IconEdit');
export const IconExam = withLightWeight(ExamIcon, 'IconExam');
export const IconExternalLink = withLightWeight(ArrowSquareOutIcon, 'IconExternalLink');
export const IconEye = withLightWeight(EyeIcon, 'IconEye');
export const IconEyeSlash = withLightWeight(EyeSlashIcon, 'IconEyeSlash');
export const IconFileCode = withLightWeight(FileCodeIcon, 'IconFileCode');
export const IconFilter = withLightWeight(FunnelIcon, 'IconFilter');
export const IconFlame = withLightWeight(FlameIcon, 'IconFlame');
export const IconFlask = withLightWeight(FlaskIcon, 'IconFlask');
export const IconFolder = withLightWeight(FolderOpenIcon, 'IconFolder');
export const IconGear = withLightWeight(GearSixIcon, 'IconGear');
export const IconGithub = withLightWeight(GithubLogoIcon, 'IconGithub');
export const IconGlobe = withLightWeight(GlobeIcon, 'IconGlobe');
export const IconGraduation = withLightWeight(GraduationCapIcon, 'IconGraduation');
export const IconGrid = withLightWeight(SquaresFourIcon, 'IconGrid');
export const IconInbox = withLightWeight(TrayIcon, 'IconInbox');
export const IconInfo = withLightWeight(InfoIcon, 'IconInfo');
export const IconKeyboard = withLightWeight(KeyboardIcon, 'IconKeyboard');
export const IconLayers = withLightWeight(StackSimpleIcon, 'IconLayers');
export const IconLightbulb = withLightWeight(LightbulbIcon, 'IconLightbulb');
export const IconLightning = withLightWeight(LightningIcon, 'IconLightning');
export const IconLock = withLightWeight(LockKeyIcon, 'IconLock');
export const IconMath = withLightWeight(MathOperationsIcon, 'IconMath');
export const IconMedical = withLightWeight(StethoscopeIcon, 'IconMedical');
export const IconMenu = withLightWeight(ListIcon, 'IconMenu');
export const IconMerge = withLightWeight(GitMergeIcon, 'IconMerge');
export const IconMoon = withLightWeight(MoonIcon, 'IconMoon');
export const IconNetwork = withLightWeight(NetworkIcon, 'IconNetwork');
export const IconPalette = withLightWeight(PaletteIcon, 'IconPalette');
export const IconPlay = withLightWeight(PlayIcon, 'IconPlay');
export const IconPlus = withLightWeight(PlusIcon, 'IconPlus');
export const IconQuestion = withLightWeight(QuestionIcon, 'IconQuestion');
export const IconRefresh = withLightWeight(ArrowClockwiseIcon, 'IconRefresh');
export const IconRobot = withLightWeight(RobotIcon, 'IconRobot');
export const IconSave = withLightWeight(FloppyDiskIcon, 'IconSave');
export const IconScales = withLightWeight(ScalesIcon, 'IconScales');
export const IconSearch = withLightWeight(MagnifyingGlassIcon, 'IconSearch');
export const IconServer = withLightWeight(HardDrivesIcon, 'IconServer');
export const IconShield = withLightWeight(ShieldCheckIcon, 'IconShield');
export const IconShuffle = withLightWeight(ShuffleIcon, 'IconShuffle');
export const IconSidebar = withLightWeight(SidebarSimpleIcon, 'IconSidebar');
export const IconSliders = withLightWeight(SlidersHorizontalIcon, 'IconSliders');
export const IconSparkle = withLightWeight(SparkleIcon, 'IconSparkle');
export const IconVolumeOn = withLightWeight(SpeakerHighIcon, 'IconVolumeOn');
export const IconVolumeOff = withLightWeight(SpeakerSlashIcon, 'IconVolumeOff');
export const IconSplit = withLightWeight(ScissorsIcon, 'IconSplit');
export const IconStack = withLightWeight(StackIcon, 'IconStack');
export const IconSun = withLightWeight(SunIcon, 'IconSun');
export const IconSyncScroll = withLightWeight(ArrowsDownUpIcon, 'IconSyncScroll');
export const IconTarget = withLightWeight(TargetIcon, 'IconTarget');
export const IconTerminal = withLightWeight(TerminalWindowIcon, 'IconTerminal');
export const IconTranslate = withLightWeight(TranslateIcon, 'IconTranslate');
export const IconTrash = withLightWeight(TrashIcon, 'IconTrash');
export const IconTrophy = withLightWeight(TrophyIcon, 'IconTrophy');
export const IconUndo = withLightWeight(ArrowCounterClockwiseIcon, 'IconUndo');
export const IconUpload = withLightWeight(UploadSimpleIcon, 'IconUpload');
export const IconWarning = withLightWeight(WarningIcon, 'IconWarning');
export const IconErrorCircle = withLightWeight(WarningCircleIcon, 'IconErrorCircle');

export function IconStar({
  size = 18,
  filled = false,
  className,
  ...rest
}: AppIconProps & { filled?: boolean }) {
  return (
    <StarIcon
      size={size}
      weight={filled ? 'fill' : 'light'}
      aria-hidden="true"
      className={cn('shrink-0', className)}
      {...rest}
    />
  );
}

export function IconFlag({
  size = 18,
  filled = false,
  className,
  ...rest
}: AppIconProps & { filled?: boolean }) {
  return (
    <FlagIcon
      size={size}
      weight={filled ? 'fill' : 'light'}
      aria-hidden="true"
      className={cn('shrink-0', className)}
      {...rest}
    />
  );
}

export function IconPin({
  size = 18,
  filled = false,
  className,
  ...rest
}: AppIconProps & { filled?: boolean }) {
  return (
    <PushPinIcon
      size={size}
      weight={filled ? 'fill' : 'light'}
      aria-hidden="true"
      className={cn('shrink-0', className)}
      {...rest}
    />
  );
}

const SUBJECT_ICON_MAP: Record<string, ComponentType<AppIconProps>> = {
  shield: IconShield,
  security: IconShield,
  infosec: IconShield,
  database: IconDatabase,
  bigdata: IconDatabase,
  server: IconServer,
  cpu: IconCpu,
  code: IconCode,
  terminal: IconTerminal,
  layers: IconLayers,
  stack: IconStack,
  book: IconBook,
  books: IconBooks,
  network: IconNetwork,
  networks: IconNetwork,
  cloud: IconCloud,
  brain: IconBrain,
  ai: IconBrain,
  lock: IconLock,
  crypto: IconLock,
  globe: IconGlobe,
  web: IconGlobe,
  math: IconMath,
  calculus: IconMath,
  atom: IconAtom,
  physics: IconAtom,
  flask: IconFlask,
  chemistry: IconFlask,
  dna: IconDna,
  biology: IconDna,
  medical: IconMedical,
  medicine: IconMedical,
  chart: IconChartLine,
  economics: IconChartLine,
  scales: IconScales,
  law: IconScales,
  translate: IconTranslate,
  languages: IconTranslate,
  graduation: IconGraduation,
  academic: IconGraduation,
  inbox: IconInbox,
  general: IconInbox,
};

export function SubjectGlyph({
  icon,
  subjectId,
  size = 18,
  className,
}: {
  icon?: string | null;
  subjectId?: string | null;
  size?: number;
  className?: string;
}) {
  const key = (icon ?? '').trim().toLowerCase();
  const idKey = (subjectId ?? '').trim().toLowerCase();
  const Glyph = SUBJECT_ICON_MAP[key] ?? SUBJECT_ICON_MAP[idKey] ?? IconBook;
  return <Glyph size={size} className={className} />;
}
