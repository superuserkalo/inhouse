/** Everything a screen can import from "@inhouse/kit". KIT.md describes it for whoever writes screens. */
import { Board } from "./data/board.tsx";
import { CalendarView } from "./data/calendar.tsx";
import { Levels } from "./data/levels.tsx";
import { LinkInput, RecordDetails, RecordDialog, RecordForm } from "./data/record-form.tsx";
import { RecordTable } from "./data/record-table.tsx";
import { WeekPlan } from "./data/week-plan.tsx";
import { addDays, date, datetime, money, now, number, relative, today } from "./format.ts";
import {
  addRow,
  ask,
  downloadCsv,
  navigate,
  removeRow,
  updateRow,
  useApp,
  useMe,
  useParams,
  useRow,
  useRows,
  useSql,
  useTable,
} from "./store.ts";
import { toast } from "./toast.ts";
import { Icon } from "./ui/base.tsx";
import { BarChart, DonutChart, LineChart } from "./ui/charts.tsx";
import {
  Checkbox,
  Choice,
  DateInput,
  DateTimeInput,
  Form,
  MoneyInput,
  NumberInput,
  SearchInput,
  Select,
  TextArea,
  TextInput,
  TimeInput,
} from "./ui/inputs.tsx";
import {
  Badge,
  Button,
  Card,
  Empty,
  Grid,
  List,
  Loading,
  Notice,
  Page,
  Panel,
  Progress,
  Row,
  Section,
  Stack,
  Stat,
} from "./ui/layout.tsx";
import { confirm, Dialog, Menu, Tabs } from "./ui/overlay.tsx";

export const kit = {
  // Data
  useRows,
  useRow,
  useSql,
  useTable,
  addRow,
  updateRow,
  removeRow,
  // The app
  useMe,
  useApp,
  useParams,
  navigate,
  ask,
  toast,
  confirm,
  downloadCsv,
  // Text
  money,
  number,
  date,
  datetime,
  relative,
  today,
  now,
  addDays,
  // Whole features
  RecordTable,
  Board,
  WeekPlan,
  CalendarView,
  Levels,
  RecordForm,
  RecordDialog,
  RecordDetails,
  // Layout
  Page,
  Section,
  Card,
  Grid,
  Stack,
  // Display
  Panel,
  Stat,
  Badge,
  List,
  Empty,
  Notice,
  Progress,
  Loading,
  Icon,
  BarChart,
  LineChart,
  DonutChart,
  // Actions
  Button,
  Menu,
  Tabs,
  Dialog,
  // Inputs
  Form,
  TextInput,
  TextArea,
  NumberInput,
  MoneyInput,
  DateInput,
  DateTimeInput,
  TimeInput,
  Select,
  Choice,
  Checkbox,
  SearchInput,
  LinkInput,
};

/** Names people reach for out of habit. They work, but the guide does not mention them. */
export const aliases = {
  Columns: Grid,
  Row,
  Input: TextInput,
  Textarea: TextArea,
  Modal: Dialog,
  Spinner: Loading,
  Skeleton: Loading,
  Alert: Notice,
  EmptyState: Empty,
  StatCard: Stat,
  Hero: Panel,
  Schedule: WeekPlan,
  Calendar: CalendarView,
  Kanban: Board,
  DataTable: RecordTable,
  PieChart: DonutChart,
  LinkPicker: LinkInput,
  RadioGroup: Choice,
  formatMoney: money,
  formatNumber: number,
  formatDate: date,
  formatDateTime: datetime,
};
