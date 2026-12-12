import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeBoxProps {
  url: string;
  label: string;
}

export const QrCodeBox: React.FC<QrCodeBoxProps> = ({ url, label }) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, {
      width: 180,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((res) => {
        if (active) setDataUrl(res);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [url]);

  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={`QR code for ${label}`}
          className="h-32 w-32 rounded border border-slate-100"
        />
      ) : (
        <div className="flex h-32 w-32 items-center justify-center rounded bg-slate-100 text-xs text-slate-500">
          QR Loading
        </div>
      )}
      <div className="text-center">
        <p className="font-mono-tabular text-xs font-medium text-slate-800">{label}</p>
        <p className="max-w-[160px] truncate text-[11px] text-slate-500">{url}</p>
      </div>
    </div>
  );
};
