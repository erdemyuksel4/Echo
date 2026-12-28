import React from 'react';
import { Music } from 'lucide-react';
import { colorFor, textColorOn } from './colors';

interface AvatarProps {
  id: string;
  name: string;
  /** Overrides the color derived from the id. */
  color?: string | null;
  size?: number;
  shape?: 'circle' | 'squircle';
  isSpeaking?: boolean;
  isBot?: boolean;
  className?: string;
  /** Base64 WebP picture shown instead of the letter. */
  image?: string;
}

export const Avatar: React.FC<AvatarProps> = ({
  id,
  name,
  color,
  size = 32,
  shape = 'circle',
  isSpeaking = false,
  isBot = false,
  className = '',
  image,
}) => {
  const background = color || colorFor(id);
  return (
    <div
      aria-hidden="true"
      className={`flex shrink-0 select-none items-center justify-center overflow-hidden font-semibold ${
        isSpeaking ? 'ring-[3px] ring-emerald-400' : ''
      } ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.42),
        borderRadius: shape === 'circle' && !isBot ? '50%' : Math.round(size * 0.32),
        backgroundColor: background,
        color: textColorOn(background),
      }}
    >
      {isBot ? (
        <Music size={Math.round(size * 0.5)} />
      ) : image ? (
        <img
          src={`data:image/webp;base64,${image}`}
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
        />
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </div>
  );
};
