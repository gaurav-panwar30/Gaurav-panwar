import { Complaint, WaterPoint } from '../types/jalmitra';

/**
 * Resize an image File to max 480px on its longest side and encode as low-bandwidth JPEG Data URL.
 */
export async function resizeImageToDataUrl(file: File, maxDim = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.58));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Resize an image from an asset URL (for demo sample photo helpers) to max 480px Data URL.
 */
export async function urlToResizedDataUrl(url: string, maxDim = 480): Promise<string> {
  const response = await fetch(url);
  const blob = await response.blob();
  const file = new File([blob], 'sample.jpg', { type: blob.type || 'image/jpeg' });
  return resizeImageToDataUrl(file, maxDim);
}

/**
 * Compute SHA-256 hex digest of a Data URL or string using Web Crypto API.
 */
export async function computeSha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Haversine distance in meters between two lat/lng coordinates.
 */
export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/**
 * Evaluate evidence flags (never auto-rejects; only routes to admin review as "suspicious").
 */
export function evaluateSuspiciousFlags(params: {
  photoHash?: string;
  existingComplaints: Complaint[];
  gps?: { lat: number; lng: number };
  waterPoint?: WaterPoint;
  aiPhotoMismatch?: boolean;
}): { flags: string[]; distanceMeters?: number } {
  const flags: string[] = [];
  let distanceMeters: number | undefined;

  if (params.photoHash) {
    const matched = params.existingComplaints.find(
      (c) => c.photoHash && c.photoHash === params.photoHash
    );
    if (matched) {
      flags.push(
        `Suspicious: Exact repeated photo hash matches existing report ${matched.id}`
      );
    }
  }

  if (params.gps && params.waterPoint) {
    distanceMeters = calculateDistanceMeters(
      params.gps.lat,
      params.gps.lng,
      params.waterPoint.lat,
      params.waterPoint.lng
    );
    if (distanceMeters > 150) {
      flags.push(
        `Suspicious: Attached GPS coordinates are ${distanceMeters}m away from ${params.waterPoint.id}`
      );
    }
  }

  if (params.aiPhotoMismatch) {
    flags.push(
      'Suspicious: Advisory AI photo check noted potential mismatch or non-water-point image (admin review required)'
    );
  }

  return { flags, distanceMeters };
}
