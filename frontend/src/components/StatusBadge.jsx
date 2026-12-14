import { CheckCircle2, Loader2, AlertTriangle, UploadCloud } from 'lucide-react';

const STATUS_MAP = {
  uploading: {
    label: 'Uploading',
    classes: 'bg-[#7C6CFF]/15 text-[#A398FF] border-[#7C6CFF]/30',
    icon: UploadCloud,
    spin: false,
  },
  processing: {
    label: 'Processing',
    classes: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    icon: Loader2,
    spin: true,
  },
  completed: {
    label: 'Completed',
    classes: 'bg-[#37C9B5]/15 text-[#37C9B5] border-[#37C9B5]/30',
    icon: CheckCircle2,
    spin: false,
  },
  failed: {
    label: 'Failed',
    classes: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    icon: AlertTriangle,
    spin: false,
  },
};

export default function StatusBadge({ status }) {
  const normalized = (status || 'completed').toLowerCase();
  const config = STATUS_MAP[normalized] || STATUS_MAP.completed;
  const Icon = config.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${config.classes}`}
    >
      <Icon className={`h-3.5 w-3.5 ${config.spin ? 'animate-spin' : ''}`} />
      {config.label}
    </span>
  );
}
