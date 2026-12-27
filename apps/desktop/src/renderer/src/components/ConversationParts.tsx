import React from 'react';

export const NewMessagesLine: React.FC = () => (
  <div role="separator" className="flex items-center gap-2 py-1" data-new-messages>
    <span className="h-px flex-1 bg-rose-500" />
    <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white">
      Yeni mesajlar
    </span>
  </div>
);

interface OlderMessagesProps {
  isLoading: boolean;
  isListEmpty: boolean;
  onLoad: () => void;
}

export const OlderMessages: React.FC<OlderMessagesProps> = ({ isLoading, isListEmpty, onLoad }) => (
  <div className="flex flex-col items-center gap-2 py-2 text-xs text-fg-mute">
    {isListEmpty && <span>Son 2 günde mesaj yok.</span>}
    <button type="button" onClick={onLoad} disabled={isLoading} className="pill-quiet">
      {isLoading ? 'Yükleniyor…' : 'Daha eski mesajları göster'}
    </button>
  </div>
);
