import React, { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { EnvironmentId, LeaderboardEntry, SurvivalRun } from '../types/game';
import { ENVIRONMENTS } from '../game/constants';
import { fetchGlobalLeaderboard, fetchPersonalRuns } from '../lib/firebaseService';

interface LeaderboardViewProps {
  user: User | null;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({ user }) => {
  const [filter, setFilter] = useState<EnvironmentId | 'all'>('all');
  const [tab, setTab] = useState<'global' | 'personal'>('global');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [runs, setRuns] = useState<SurvivalRun[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    if (tab === 'global') {
      fetchGlobalLeaderboard(filter)
        .then((res) => {
          if (active) setEntries(res);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else if (user) {
      fetchPersonalRuns(user.uid)
        .then((res) => {
          if (active) setRuns(res);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      setRuns([]);
      setLoading(false);
    }
    return () => {
      active = false;
    };
  }, [filter, tab, user]);

  const envLabel = (id: EnvironmentId) =>
    ENVIRONMENTS.find((e) => e.id === id)?.name || id;

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold text-zinc-100 flex items-center gap-2.5">
            <Trophy className="w-7 h-7 text-amber-400" />
            Global Survival Standings
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Verified survival scores across all containment sectors.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#12161D] border border-white/10 rounded-md">
          <button
            type="button"
            onClick={() => setTab('global')}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
              tab === 'global'
                ? 'bg-amber-500 text-zinc-950'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            Global Top 25
          </button>
          <button
            type="button"
            onClick={() => setTab('personal')}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
              tab === 'personal'
                ? 'bg-amber-500 text-zinc-950'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            My Match History
          </button>
        </div>
      </div>

      {tab === 'global' && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'outpost', 'cryolab', 'forest'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                filter === f
                  ? 'bg-zinc-100 text-zinc-950 font-semibold'
                  : 'bg-[#12161D] text-zinc-300 border border-white/10 hover:border-white/25'
              }`}
            >
              {f === 'all' ? 'All Sectors' : envLabel(f)}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="bg-[#12161D] border border-white/10 rounded-lg p-12 text-center text-sm text-zinc-400">
          Loading survival records...
        </div>
      ) : tab === 'global' ? (
        entries.length === 0 ? (
          <div className="bg-[#12161D] border border-white/10 rounded-lg p-12 text-center space-y-2">
            <p className="text-sm text-zinc-300 font-medium">No verified runs recorded yet.</p>
            <p className="text-xs text-zinc-500">
              Sign in with Google and complete or extract from a mission to claim the top rank.
            </p>
          </div>
        ) : (
          <div className="bg-[#12161D] border border-white/10 rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-zinc-400">
                  <th className="py-3 px-4 font-medium">Rank</th>
                  <th className="py-3 px-4 font-medium">Survivor</th>
                  <th className="py-3 px-4 font-medium">Sector</th>
                  <th className="py-3 px-4 font-medium">Mode</th>
                  <th className="py-3 px-4 font-medium text-right">Wave</th>
                  <th className="py-3 px-4 font-medium text-right">Kills</th>
                  <th className="py-3 px-4 font-medium text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-sm">
                {entries.map((e, i) => (
                  <tr key={e.id || i} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4 font-mono-tabular text-amber-400 font-semibold">
                      #{i + 1}
                    </td>
                    <td className="py-3 px-4 font-medium text-zinc-100">{e.playerName}</td>
                    <td className="py-3 px-4 text-zinc-300">{envLabel(e.environment)}</td>
                    <td className="py-3 px-4 text-zinc-400 capitalize">{e.mode}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-zinc-200">
                      {e.waveReached}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-zinc-300">
                      {e.kills}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-amber-300">
                      {e.score.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : !user ? (
        <div className="bg-[#12161D] border border-white/10 rounded-lg p-12 text-center text-sm text-zinc-400">
          Sign in with Google to view your personal match history.
        </div>
      ) : runs.length === 0 ? (
        <div className="bg-[#12161D] border border-white/10 rounded-lg p-12 text-center text-sm text-zinc-400">
          No completed runs recorded on your account yet.
        </div>
      ) : (
        <div className="bg-[#12161D] border border-white/10 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-xs text-zinc-400">
                <th className="py-3 px-4 font-medium">Sector</th>
                <th className="py-3 px-4 font-medium">Outcome</th>
                <th className="py-3 px-4 font-medium">Mode</th>
                <th className="py-3 px-4 font-medium text-right">Wave</th>
                <th className="py-3 px-4 font-medium text-right">Kills</th>
                <th className="py-3 px-4 font-medium text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-sm">
              {runs.map((r, i) => (
                <tr key={r.id || i} className="hover:bg-white/[0.02]">
                  <td className="py-3 px-4 text-zinc-100 font-medium">{envLabel(r.environment)}</td>
                  <td className="py-3 px-4">
                    <span
                      className={
                        r.outcome === 'extracted' ? 'text-emerald-400 font-medium' : 'text-red-400'
                      }
                    >
                      {r.outcome === 'extracted' ? 'Extracted' : 'Overrun'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-zinc-400 capitalize">{r.mode}</td>
                  <td className="py-3 px-4 text-right font-mono-tabular text-zinc-200">
                    {r.waveReached}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-tabular text-zinc-300">{r.kills}</td>
                  <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-amber-300">
                    {r.score.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
