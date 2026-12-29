import React, { useLayoutEffect } from 'react';
import { useChatStore } from '../stores/useChatStore';
import { EchoMark } from './ui/EchoMark';

/** The upper edge of the ordinary window. Everything that fills the window starts below it. */
export const TitleBar: React.FC = () => {
  const groupName = useChatStore((s) => s.groups.find((g) => g.id === s.activeGroupId)?.name);

  useLayoutEffect(() => {
    const { style } = document.documentElement;
    style.setProperty('--title-bar', '40px');
    return () => {
      style.removeProperty('--title-bar');
    };
  }, []);

  return (
    <header
      data-title-bar
      className="title-bar fixed inset-x-0 top-0 z-[60] flex h-10 select-none items-center gap-2 bg-ink pl-4"
    >
      <EchoMark className="w-6 shrink-0" />
      <span className="text-xs font-semibold text-white">Echo</span>
      {groupName && (
        <span className="absolute left-1/2 max-w-[40%] -translate-x-1/2 truncate text-xs font-medium text-fg-mute">
          {groupName}
        </span>
      )}
    </header>
  );
};
