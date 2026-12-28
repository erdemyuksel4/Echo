import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useRequiredUpdateStore } from '../stores/useRequiredUpdateStore';
import { Backdrop } from './ui/Backdrop';

/** Covers the panels while this version is too old. A voice conversation goes on behind it. */
export const RequiredUpdate: React.FC = () => {
  const isRequired = useRequiredUpdateStore((s) => s.isRequired);
  const [percent, setPercent] = useState(0);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    if (!window.echoApi) return;
    const stops = [
      window.echoApi.onUpdateProgress((progress) => setPercent(Math.round(progress.percent))),
      window.echoApi.onUpdateDownloaded(() => setIsReady(true)),
    ];
    return () => stops.forEach((stop) => stop());
  }, []);

  if (!isRequired) return null;
  return (
    <Backdrop isBlocking>
      <div
        role="dialog"
        aria-label="Echo’yu güncelle"
        className="w-full max-w-sm rounded-2xl bg-panel p-6 text-center"
      >
        <h2 className="panel-title">Echo’yu güncelle</h2>
        <p className="mt-2 text-sm text-fg-soft">
          Mesajlar artık uçtan uca şifreli. Bu sürüm onları yazamıyor, devam etmek için yeni sürüm
          gerekiyor.
        </p>
        <div className="mt-5 flex justify-center">
          {isReady ? (
            <button
              type="button"
              className="pill-primary"
              onClick={() => window.echoApi.quitAndInstall()}
            >
              <RefreshCw className="h-4 w-4" />
              Güncelle ve yeniden başlat
            </button>
          ) : (
            <button
              type="button"
              className="pill-quiet"
              onClick={() => void window.echoApi.checkForUpdates()}
            >
              {percent > 0 ? `İndiriliyor, %${percent}` : 'Yeni sürümü ara'}
            </button>
          )}
        </div>
      </div>
    </Backdrop>
  );
};
