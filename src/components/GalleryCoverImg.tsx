import React, { useEffect, useState } from 'react';
import { resolveGalleryCoverSrc } from '../utils/galleryPreview';

interface GalleryCoverImgProps {
  src: string;
  alt: string;
  className?: string;
  onPermanentFail?: () => void;
}

export default function GalleryCoverImg({
  src,
  alt,
  className,
  onPermanentFail
}: GalleryCoverImgProps) {
  const [stage, setStage] = useState(0);

  useEffect(() => {
    setStage(0);
  }, [src]);

  const resolved = resolveGalleryCoverSrc(src, stage);
  if (!resolved) return null;

  return (
    <img
      src={resolved}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (stage < 2) {
          setStage((s) => s + 1);
        } else {
          onPermanentFail?.();
        }
      }}
      className={className}
    />
  );
}
