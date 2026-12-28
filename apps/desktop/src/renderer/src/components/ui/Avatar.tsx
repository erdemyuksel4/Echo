import React, { useState } from 'react';
import { Music } from 'lucide-react';
import { useProfileStore } from '../../stores/useProfileStore';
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
  /** Replaces the person's own picture; null shows the letter. */
  imageUrl?: string | null;
  /** Plays a GIF all the time instead of only under the pointer. */
  isMoving?: boolean;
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
  imageUrl,
  isMoving = false,
}) => {
  const [isHovered, setIsHovered] = useState(false);
  const profile = useProfileStore((s) => (shape === 'circle' ? s.profiles[id] : undefined));
  const still = image ? `data:image/webp;base64,${image}` : profile?.avatarUrl;
  const moving = isMoving || isHovered ? profile?.movingAvatarUrl : null;
  const source = imageUrl === undefined ? (moving ?? still) : imageUrl;
  const background = color || colorFor(id);
  return (
    <div
      aria-hidden="true"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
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
      ) : source ? (
        <img src={source} alt="" draggable={false} className="h-full w-full object-cover" />
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </div>
  );
};
