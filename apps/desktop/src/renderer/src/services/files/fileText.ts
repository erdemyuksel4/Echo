import { RELAY_MAX_FILE_BYTES, type Download } from '@echo/shared';
import type { DownloadStatus } from '../../stores/useFileStore';
import { percentOf } from './downloading';

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

export function formatBytes(bytes: number): string {
  const unit = bytes > 0 ? Math.min(UNITS.length - 1, Math.floor(Math.log2(bytes) / 10)) : 0;
  const value = Math.round((bytes / 1024 ** unit) * 10) / 10;
  return `${value.toLocaleString('tr-TR')} ${UNITS[unit]}`;
}

function formatRest(seconds: number): string {
  if (seconds < 60) return 'bir dakikadan az kaldı';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} dk kaldı`;
  return `${Math.floor(minutes / 60)} sa ${minutes % 60} dk kaldı`;
}

/** What a download is doing, in one short line. */
export function describeDownload(
  download: Download,
  status: DownloadStatus | undefined,
  speed: number | undefined,
): string {
  const percent = `%${percentOf(download)}`;
  switch (status) {
    case 'asking':
    case 'connecting':
      return `${percent} · Bağlanıyor`;
    case 'pending':
      return 'Göndereni bekliyor, isteğini kabul etmesi gerek';
    case 'busy':
      return `${percent} · Sırada`;
    case 'running': {
      if (!speed) return `${percent} · İndiriliyor`;
      const left = download.size * (1 - percentOf(download) / 100);
      return `${percent} · ${formatBytes(speed)}/sn · ${formatRest(left / speed)}`;
    }
    case 'offline':
      return `${percent} · İkiniz de çevrimiçi olunca devam eder`;
    case 'noDirect':
      return download.size > RELAY_MAX_FILE_BYTES
        ? `${percent} · İnternet bağlantılarınız doğrudan bağlanmaya izin vermiyor. 500 MB üstü dosyalar için bu gerekli. Yeniden denenecek.`
        : `${percent} · Bağlanılamadı, yeniden denenecek`;
    case 'denied':
      return 'Gönderen kabul etmedi';
    case 'gone':
      return 'Gönderen artık paylaşmıyor';
    case 'changed':
      return 'Dosya gönderenin bilgisayarında değişmiş, yeniden göndermesi gerek';
    case 'noSpace':
      return 'Diskinde yeterli boş yer yok';
    case 'failed':
      return `${percent} · Dosya diske yazılamadı`;
    default:
      return `${percent} · Duraklatıldı`;
  }
}
