import { icons } from '@/utils/icons';
export function AppIcon({ name, className = '' }: { name: string; className?: string }) {
  return (
    <svg className={`icon ${className}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={icons[name] ?? icons.file} />
    </svg>
  );
}
