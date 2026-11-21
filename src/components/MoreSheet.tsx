import React, { useEffect } from 'react';
import { useTheme, type ThemePreference } from '../hooks/useTheme';
import type { Icon as IconType } from './icons';
import { IconCheck, IconHelp, IconMonitor, IconMoon, IconSun } from './icons';

interface MoreSheetProps {
  open: boolean;
  onClose: () => void;
  tabs: { id: string; label: string; icon: IconType }[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  onOpenExplanation: () => void;
}

const THEMES: { value: ThemePreference; label: string; icon: IconType }[] = [
  { value: 'system', label: 'Tự động', icon: IconMonitor },
  { value: 'light', label: 'Sáng', icon: IconSun },
  { value: 'dark', label: 'Tối', icon: IconMoon },
];

/** Bottom sheet for the screens that do not fit in the five-slot tab bar. */
export const MoreSheet: React.FC<MoreSheetProps> = ({
  open,
  onClose,
  tabs,
  activeTab,
  onSelectTab,
  onOpenExplanation,
}) => {
  const { preference, changeTheme } = useTheme();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="bg-scrim/50 fade-in fixed inset-0 z-50 flex items-end backdrop-blur-xs xl:hidden"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Thêm"
        onClick={(e) => e.stopPropagation()}
        className="bg-paper sheet-in modal-safe-pb w-full rounded-t-3xl px-4 pt-2.5 shadow-2xl"
      >
        <div aria-hidden="true" className="bg-rule-strong mx-auto mb-3 h-1 w-9 rounded-full" />

        <ul className="border-rule divide-rule divide-y border-y">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = tab.id === activeTab;
            return (
              <li key={tab.id}>
                <button
                  onClick={() => onSelectTab(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className="active:bg-wash flex h-14 w-full cursor-pointer items-center gap-3.5 px-1 text-left text-[16px]"
                >
                  <Icon
                    className={`h-[22px] w-[22px] ${active ? 'text-accent-700' : 'text-muted'}`}
                  />
                  <span className={`flex-1 ${active ? 'text-ink font-semibold' : 'text-ink'}`}>
                    {tab.label}
                  </span>
                  {active && <IconCheck className="text-accent-700 h-4 w-4" />}
                </button>
              </li>
            );
          })}
          <li>
            <button
              onClick={onOpenExplanation}
              className="active:bg-wash flex h-14 w-full cursor-pointer items-center gap-3.5 px-1 text-left text-[16px]"
            >
              <IconHelp className="text-muted h-[22px] w-[22px]" />
              <span className="text-ink flex-1">Điểm AI được tính thế nào?</span>
            </button>
          </li>
        </ul>

        <div className="py-4">
          <div className="text-muted mb-2 text-[13px] font-medium">Giao diện</div>
          <div
            role="radiogroup"
            aria-label="Giao diện"
            className="bg-wash grid grid-cols-3 rounded-xl p-1"
          >
            {THEMES.map((t) => {
              const Icon = t.icon;
              const selected = preference === t.value;
              return (
                <button
                  key={t.value}
                  role="radio"
                  aria-checked={selected}
                  onClick={() => changeTheme(t.value)}
                  className={`flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] text-[14px] transition-colors ${
                    selected
                      ? 'bg-surface text-ink font-semibold shadow-sm'
                      : 'text-muted font-medium'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
