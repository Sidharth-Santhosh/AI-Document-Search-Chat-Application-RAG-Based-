import { Link } from 'react-router-dom';
import { FileSearch } from 'lucide-react';

export default function BrandLogo({ to = '/', size = 'md', showSubtitle = false }) {
  const iconBoxSize = size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';
  const iconSize = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
  const titleSize = size === 'sm' ? 'text-sm' : 'text-base';

  return (
    <Link to={to} className="inline-flex items-center gap-2.5 group focus:outline-none">
      <div
        className={`${iconBoxSize} flex items-center justify-center rounded-lg bg-[#7C6CFF]/15 border border-[#7C6CFF]/30 text-[#7C6CFF] group-hover:bg-[#7C6CFF]/20 transition-colors`}
      >
        <FileSearch className={iconSize} />
      </div>
      <div className="flex flex-col">
        <span className={`${titleSize} font-semibold tracking-tight text-[#F5F5F7] leading-none`}>
          DocuMind AI
        </span>
        {showSubtitle && (
          <span className="mt-1 text-[11px] text-[#969BAA] leading-none">
            AI Document Assistant
          </span>
        )}
      </div>
    </Link>
  );
}
