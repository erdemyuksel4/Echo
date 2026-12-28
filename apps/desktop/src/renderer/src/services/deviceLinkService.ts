import QRCode from 'qrcode';
import type {
  DeviceLinkInitResponse,
  DeviceLinkClaimResponse,
  DeviceLinkSessionState,
} from '@echo/shared';
import { SERVER_HTTP_URL } from '../config';
import { useAuthStore } from '../stores/useAuthStore';

export interface DeviceLinkInitResult extends DeviceLinkInitResponse {
  qrDataUrl: string;
  qrPayload: string;
}

export class DeviceLinkService {
  /**
   * Yeni cihazda (Cihaz B) eşleme oturumu başlatır ve QR kod üretir.
   */
  async initSession(): Promise<DeviceLinkInitResult> {
    // The matching private key stays in the main process.
    const publicKeyHex = await window.echoApi.startDeviceLink();

    const res = await fetch(`${SERVER_HTTP_URL}/api/auth/link/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tempPublicKeyHex: publicKeyHex,
        deviceInfo: 'Echo Masaüstü',
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Oturum başlatılamadı');
    }

    const data = (await res.json()) as DeviceLinkInitResponse;

    // QR Kod içeriği: uygulama bağlantısı formatında
    const qrPayload = `echo-link://${data.sessionId}?code=${data.linkCode}&key=${publicKeyHex}`;

    // SVG / Canvas QR Kod veri URL'i oluştur (karanlık temaya uyumlu)
    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      width: 256,
      margin: 2,
      color: {
        dark: '#ffffff',
        light: '#0f172a', // slate-900
      },
    });

    return {
      ...data,
      qrDataUrl,
      qrPayload,
    };
  }

  /**
   * Cihaz B'nin oturum durumunu sorgular (Polling).
   */
  async pollStatus(sessionId: string): Promise<DeviceLinkSessionState> {
    const res = await fetch(`${SERVER_HTTP_URL}/api/auth/link/status/${sessionId}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Oturum durumu alınamadı');
    }
    return (await res.json()) as DeviceLinkSessionState;
  }

  /**
   * Cihaz B oturum onaylandığında kimliği çözer ve içeri aktarır.
   */
  async completeTransfer(sessionState: DeviceLinkSessionState): Promise<boolean> {
    if (
      sessionState.status !== 'approved' ||
      !sessionState.encryptedPayload ||
      !sessionState.claimerTempPublicKeyHex
    ) {
      return false;
    }

    await useAuthStore.getState().receiveIdentity({
      claimerTempPublicKeyHex: sessionState.claimerTempPublicKeyHex,
      encryptedPayload: sessionState.encryptedPayload,
    });
    return true;
  }

  /**
   * Giriş yapılmış cihazda (Cihaz A) 6 haneli kodu girerek hedef oturumu çeker.
   */
  async claimCode(
    linkCode: string,
    claimerDisplayName: string,
  ): Promise<DeviceLinkClaimResponse> {
    const res = await fetch(`${SERVER_HTTP_URL}/api/auth/link/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        linkCode,
        claimerDisplayName,
        claimerDeviceInfo: 'Echo Masaüstü',
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Kod doğrulanamadı veya süresi dolmuş');
    }

    return (await res.json()) as DeviceLinkClaimResponse;
  }

  /**
   * Cihaz A oturuma onay verir: Mevcut kimliği E2EE şifreleyerek yükler.
   */
  async approveSession(
    sessionId: string,
    targetTempPublicKeyHex: string,
  ): Promise<void> {
    const sealed = await window.echoApi.sealIdentityFor(targetTempPublicKeyHex);
    if (!sealed) {
      throw new Error('Aktarılacak kimlik bulunamadı');
    }

    const res = await fetch(`${SERVER_HTTP_URL}/api/auth/link/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId,
        ...sealed,
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Onay gönderilemedi');
    }
  }

  /**
   * Cihaz A oturumu reddeder.
   */
  async rejectSession(sessionId: string): Promise<void> {
    const res = await fetch(`${SERVER_HTTP_URL}/api/auth/link/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Reddedilemedi');
    }
  }
}

export const deviceLinkService = new DeviceLinkService();
