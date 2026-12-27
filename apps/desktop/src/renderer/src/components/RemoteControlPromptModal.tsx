import React, { useEffect } from 'react';
import { isOverlayOpen } from '../stores/useOverlayStore';
import { ShieldAlert, Check, X, MousePointer2 } from 'lucide-react';
import { useRemoteControlStore } from '../stores/useRemoteControlStore';
import { wsService } from '../services/websocket';

export const RemoteControlPromptModal: React.FC = () => {
  const { pendingRequest, setPendingRequest, startControlled } = useRemoteControlStore();

  // While the panels are closed nobody would see the request.
  useEffect(() => {
    if (!pendingRequest || isOverlayOpen()) return;
    void window.echoApi?.showNotification({
      title: 'Uzaktan kontrol isteği',
      body: `${pendingRequest.requesterDisplayName} ekranını kontrol etmek istiyor.`,
    });
  }, [pendingRequest]);

  if (!pendingRequest) return null;

  const handleApprove = () => {
    wsService.sendRemoteControlResponse(
      pendingRequest.channelId,
      pendingRequest.requesterUserId,
      true,
    );
    startControlled(pendingRequest.requesterUserId, pendingRequest.requesterDisplayName);
  };

  const handleReject = () => {
    wsService.sendRemoteControlResponse(
      pendingRequest.channelId,
      pendingRequest.requesterUserId,
      false,
    );
    setPendingRequest(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 duration-150 select-none">
      <div className="w-full max-w-md rounded-2xl bg-panel border border-line p-6 shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
            <MousePointer2 className="h-6 w-6 animate-pulse" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-white">Uzaktan Kontrol İsteği</h3>
            <p className="text-xs text-fg-mute">TeamViewer tarzı ekran ve fare kontrolü</p>
          </div>
        </div>

        <div className="rounded-xl bg-ink p-4 border border-line text-xs text-fg-soft space-y-2">
          <p>
            <strong className="text-accent-soft font-semibold">
              {pendingRequest.requesterDisplayName}
            </strong>{' '}
            kullanıcısı bilgisayarınızı uzaktan kontrol etmek için izin talep ediyor.
          </p>
          <div className="flex items-start gap-1.5 text-amber-400/90 text-[12px] pt-1">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              İzin verdiğinizde karşı taraf ekranınızda imlecini hareket ettirebilir ve tıklama
              yapabilir. İstediğiniz an kontrolü iptal edebilirsiniz.
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleReject}
            className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-fg-soft hover:text-white hover:bg-raised border border-line transition cursor-pointer"
          >
            <X className="h-4 w-4 text-rose-400" />
            <span>Reddet</span>
          </button>
          <button
            type="button"
            onClick={handleApprove}
            className="flex items-center gap-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-semibold shadow-lg shadow-emerald-600/30 transition cursor-pointer"
          >
            <Check className="h-4 w-4" />
            <span>İzin Ver</span>
          </button>
        </div>
      </div>
    </div>
  );
};
