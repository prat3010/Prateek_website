'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { isAdminEmail } from '@/lib/auth';
import { Layers, ShieldCheck, Bot, UserCheck } from 'lucide-react';
import styles from './WorkspaceSwitcher.module.css';

interface WorkspaceSwitcherProps {
  active: 'dashboard' | 'rag';
  variant?: 'card' | 'inline';
  showUserBadge?: boolean;
}

export function WorkspaceSwitcher({
  active,
  variant = 'card',
  showUserBadge = false,
}: WorkspaceSwitcherProps) {
  const { user } = useAuth();
  const isAdmin = isAdminEmail(user?.email);

  const switcherLinks = (
    <div className={variant === 'inline' ? styles.inlineSwitchGroup : styles.switchGroup}>
      <Link
        href={isAdmin ? '/admin' : '/dashboard'}
        className={`${styles.switchBtn} ${active === 'dashboard' ? styles.activeDashboard : ''}`}
      >
        {isAdmin ? <ShieldCheck size={15} aria-hidden="true" /> : <Layers size={15} aria-hidden="true" />}
        <span>{isAdmin ? 'Master Admin Center' : 'Client Portal'}</span>
      </Link>
      <Link
        href="/rag/app"
        className={`${styles.switchBtn} ${active === 'rag' ? styles.activeRag : ''}`}
      >
        <Bot size={15} aria-hidden="true" />
        <span>Retriever Studio</span>
      </Link>
    </div>
  );

  if (variant === 'inline') {
    return switcherLinks;
  }

  return (
    <div className={styles.container}>
      {switcherLinks}

      {showUserBadge && user && (
        <div className={styles.userBadge}>
          <span className={styles.userDot} />
          <UserCheck size={14} aria-hidden="true" />
          <span>{user.email}</span>
        </div>
      )}
    </div>
  );
}

