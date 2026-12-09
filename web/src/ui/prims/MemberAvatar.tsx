import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { User } from 'lucide-react';
import type { Member } from '../../domain/types';
import { AncestralHallIcon } from './AncestralHallIcon';
import s from './MemberAvatar.module.css';

export interface AvatarProps {
  member: Pick<Member, 'fullName' | 'isDeceased' | 'avatarUrl'>;
  size?: number;
}

/** Ảnh đại diện tròn — người đã khuất dùng biểu tượng Từ đường thương hiệu. */
export function MemberAvatar({ member, size = 54 }: AvatarProps): ReactNode {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [member.avatarUrl]);
  const showImg = member.avatarUrl !== '' && !broken;
  return (
    <span className={`${s.avatar} ${member.isDeceased ? s.deceased : s.alive}`} style={{ width: size, height: size }} title={member.fullName}>
      {showImg ? (
        <img className={s.img} src={member.avatarUrl} alt="" onError={() => setBroken(true)} />
      ) : member.isDeceased ? (
        <AncestralHallIcon size={Math.round(size * 0.56)} />
      ) : (
        <User size={Math.round(size * 0.6)} strokeWidth={2} aria-hidden />
      )}
    </span>
  );
}
