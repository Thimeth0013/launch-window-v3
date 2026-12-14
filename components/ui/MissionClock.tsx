'use client';

import { useState, useEffect } from 'react';
import { useServerTime } from '../../app/lib/hooks/useServerTime';
import { AlertTriangle, Activity } from 'lucide-react';
import { formatNet, isHourNet, isPreciseNet, type NetPrecision } from '@/components/launch-story/primitives';
import RollingNumber from '@/components/ui/RollingNumber';

// UPDATED INTERFACE: Matches the MongoDB schema exactly
interface MissionClockProps {
  launchDate: Date;
  status: {
    id?: number;
    name: string;
    abbrev: string;
    description?: string;
  };
  updates?: Array<{
    id: number;
    comment: string;
    created_on: string;
  }>;
  /**
   * LL2 net_precision. Coarser than a minute (hour excepted) means there is
   * no real T-0 yet, so the clock shows the date at its known precision
   * ("NET Q4 2026") instead of a seconds countdown.
   */
  netPrecision?: NetPrecision;
}

export default function MissionClock({ launchDate, status, updates, netPrecision }: MissionClockProps) {
  const precise = isPreciseNet(netPrecision) || isHourNet(netPrecision);
  const { getServerTime, isLoading: timeSyncLoading } = useServerTime();
  const [timeLeft, setTimeLeft] = useState({ d: '00', h: '00', m: '00', s: '00', prefix: 'T-' });
  const [isHold, setIsHold] = useState(false);
  const [holdReason, setHoldReason] = useState('');

  useEffect(() => {
    const statusName = status.name.toLowerCase();
    if (statusName.includes('hold') || statusName.includes('scrub')) {
      setIsHold(true);
      if (updates && updates.length > 0) {
        const latestUpdate = [...updates].sort((a, b) => 
          new Date(b.created_on).getTime() - new Date(a.created_on).getTime()
        )[0];
        setHoldReason(latestUpdate.comment);
      } else {
        setHoldReason(`System Alert: ${status.name}`);
      }
    } else {
      setIsHold(false);
      setHoldReason('');
    }
  }, [status, updates]);

  useEffect(() => {
    if (timeSyncLoading) return;

    if (!precise) return;
    const interval = setInterval(() => {
      if (isHold) return;

      const now = getServerTime();
      const launch = new Date(launchDate);
      const diff = launch.getTime() - now.getTime();
      const absDiff = Math.abs(diff);
      
      const d = Math.floor(absDiff / (1000 * 60 * 60 * 24));
      const h = Math.floor((absDiff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const m = Math.floor((absDiff % (1000 * 60 * 60)) / (1000 * 60));
      const s = Math.floor((absDiff % (1000 * 60)) / 1000);

      setTimeLeft({
        d: String(d).padStart(2, '0'),
        h: String(h).padStart(2, '0'),
        m: String(m).padStart(2, '0'),
        s: String(s).padStart(2, '0'),
        prefix: diff > 0 ? 'T-' : 'T+'
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [launchDate, getServerTime, timeSyncLoading, isHold, precise]);

  if (timeSyncLoading && precise) {
    return (
      <div className="flex justify-evenly items-center py-8">
        <div className='flex gap-4'>
          <Activity className="w-4 h-4 text-[#18BBF7]" />
          <div className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#18BBF7] animate-pulse">
            Synchronizing Atomic Clock...
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col items-center justify-center w-full max-w-3xl mx-auto">
      {/* STATUS BLOCK */}
      <div className="flex flex-col items-center gap-3 mb-8">
        <h3 className="text-xs font-black uppercase tracking-[0.4em] text-[#18BBF7] drop-shadow-lg">
          Mission Clock // {' '}
          <span className={`${
            status.name.toLowerCase().includes('go') ? 'text-green-400' : 
            isHold ? 'text-red-500 animate-pulse' : 
            'text-[#18BBF7]'
          }`}>
            {status.name}
          </span>
        </h3>

        {isHold && (
          <div className="flex items-start gap-3 text-red-500/80 max-w-md pt-3 border-t border-red-500/20">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span className="text-[10px] font-mono uppercase tracking-[0.2em] leading-relaxed italic">
              {holdReason}
            </span>
          </div>
        )}
      </div>

      {!precise ? (
        <div className="flex flex-col items-center">
          <div className="flex items-baseline gap-3 md:gap-4">
            <span className="text-sm md:text-base font-bold uppercase tracking-[0.3em] text-zinc-400">NET</span>
            <span className="font-mono text-3xl md:text-5xl font-bold tracking-tight text-white">
              {formatNet(launchDate, netPrecision)}
            </span>
          </div>
          <span className="mt-4 text-[10px] font-bold uppercase tracking-[0.3em] text-zinc-400">
            Exact launch time not yet announced
          </span>
        </div>
      ) : (
      <>
      {/* 2. UPDATED LAYOUT: Time units grid with inline prefix */}
      <div className="flex items-start justify-center gap-2 md:gap-4 lg:gap-6">
        
        {/* The Prefix - Now shares the exact same baseline as the numbers */}
        <div className="flex flex-col items-center justify-start">
            <div className={`text-2xl md:text-5xl font-bold leading-none ${isHold ? 'text-red-500 animate-pulse' : 'text-white'}`}>
              {timeLeft.prefix}
            </div>
            {/* Invisible spacer to match the height of the "Days/Hrs" labels */}
            <span className="text-[9px] font-bold uppercase tracking-[0.4em] mt-4 opacity-0 select-none">
              T-
            </span>
        </div>

        <TimeUnit value={timeLeft.d} label="Days" isHold={isHold} />
        <div className={`text-2xl md:text-5xl sleading-none self-start mt-2 animate-pulse ${isHold ? 'text-red-900/50' : 'text-[#18BBF7]/80'}`}>:</div>
        
        <TimeUnit value={timeLeft.h} label="Hrs" isHold={isHold} />
        <div className={`text-2xl md:text-5xl leading-none self-start mt-2 animate-pulse ${isHold ? 'text-red-900/50' : 'text-[#18BBF7]/80'}`}>:</div>
        
        <TimeUnit value={timeLeft.m} label="Min" isHold={isHold} />
        <div className={`text-2xl md:text-5xl leading-none self-start mt-2 animate-pulse ${isHold ? 'text-red-900/50' : 'text-[#18BBF7]/80'}`}>:</div>
        
        <TimeUnit value={timeLeft.s} label="Sec" isHold={isHold} />
      </div>
      {isHourNet(netPrecision) && (
        <span className="mt-4 text-[10px] font-bold uppercase tracking-[0.3em] text-zinc-400">
          Time accurate to the hour
        </span>
      )}
      </>
      )}
    </div>
  );
}

function TimeUnit({ value, label, isHold }: { value: string, label: string, isHold: boolean }) {
  return (
    <div className="flex flex-col items-center min-w-12 md:min-w-18">
      <span className={`
        font-mono text-2xl md:text-5xl font-bold tracking-tighter leading-none tabular-nums
        ${isHold ? 'text-red-900/50' : 'text-white'}
      `}>
        <RollingNumber value={value} />
      </span>
      <span className="text-[9px] font-bold uppercase tracking-[0.4em] text-gray-400 mt-4 text-center">
        {label}
      </span>
    </div>
  );
}