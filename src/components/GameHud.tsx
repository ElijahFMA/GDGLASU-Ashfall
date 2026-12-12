import React, { useState } from 'react';
import {
  Crosshair,
  Flashlight,
  Heart,
  Pause,
  Play,
  Send,
  Shield,
  ShoppingBag,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import type { GameMode, HudState, WeaponId } from '../types/game';
import { WEAPONS, WEAPON_ORDER } from '../game/constants';
import type { GameActionsRef } from './GameCanvas';
import { soundEngine } from '../game/soundEngine';

interface GameHudProps {
  hud: HudState | null;
  mode: GameMode;
  roomCode: string | null;
  armoryOpen: boolean;
  onCloseArmory: () => void;
  onOpenArmory: () => void;
  actionsRef: React.MutableRefObject<GameActionsRef | null>;
  onAbortMatch: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  mode,
  roomCode,
  armoryOpen,
  onCloseArmory,
  onOpenArmory,
  actionsRef,
  onAbortMatch,
}) => {
  const [volume, setVolume] = useState(soundEngine.getVolume());
  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [chatInput, setChatInput] = useState('');

  if (!hud) {
    return (
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#090B0E]/80 text-zinc-200">
        <p className="font-display text-xl tracking-wide">Deploying into sector...</p>
      </div>
    );
  }

  const activeSpec = WEAPONS[hud.activeWeapon];
  const activeState = hud.weapons[hud.activeWeapon];

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    soundEngine.setVolume(val);
    if (muted && val > 0) {
      setMuted(false);
      soundEngine.setMuted(false);
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none">
      {/* Damage Vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          className="absolute inset-0 transition-opacity duration-75"
          style={{
            opacity: hud.damageFlash * 0.55,
            boxShadow: 'inset 0 0 120px 36px rgba(220, 38, 38, 0.9)',
          }}
        />
      )}

      {/* Center Crosshair & Hitmarker */}
      {!armoryOpen && !hud.paused && !hud.gameOver && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="relative flex items-center justify-center">
            <div className="w-1 h-1 rounded-full bg-amber-300/90" />
            <div className="absolute w-3 h-[1.5px] -left-4 bg-white/75" />
            <div className="absolute w-3 h-[1.5px] -right-4 bg-white/75" />
            <div className="absolute h-3 w-[1.5px] -top-4 bg-white/75" />
            <div className="absolute h-3 w-[1.5px] -bottom-4 bg-white/75" />
            {hud.hitMarker && (
              <div
                className={`absolute w-6 h-6 rotate-45 border-2 ${
                  hud.hitMarker === 'headshot' ? 'border-amber-400 scale-110' : 'border-white'
                }`}
              />
            )}
          </div>
        </div>
      )}

      {/* Top Left: Wave & Objective Bar */}
      <div className="absolute top-4 left-4 flex flex-col gap-2 max-w-sm">
        <div className="bg-[#0C0F14]/90 border border-white/10 rounded-md px-4 py-2.5 flex items-center gap-4">
          <div>
            <div className="text-xs text-zinc-400">Wave</div>
            <div className="font-display text-2xl font-bold text-amber-400 tabular-nums leading-none">
              {String(hud.wave).padStart(2, '0')}
            </div>
          </div>
          <div className="h-7 w-px bg-white/10" />
          <div>
            <div className="text-xs text-zinc-400">
              {hud.waveState === 'combat' ? 'Hostiles' : 'Next Wave'}
            </div>
            <div className="font-mono-tabular text-lg font-semibold text-zinc-100 leading-none">
              {hud.waveState === 'combat' ? hud.zombiesRemaining : `${hud.intermissionSec}s`}
            </div>
          </div>
          <div className="h-7 w-px bg-white/10" />
          <div>
            <div className="text-xs text-zinc-400">Score</div>
            <div className="font-mono-tabular text-lg font-semibold text-zinc-100 leading-none">
              {hud.score.toLocaleString()}
            </div>
          </div>
        </div>

        {hud.activeObjective && (
          <div className="bg-[#0C0F14]/90 border border-white/10 rounded-md px-3.5 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-amber-400">
                {hud.activeObjective.completed ? 'Objective Complete' : hud.activeObjective.title}
              </span>
              <span className="font-mono-tabular text-xs text-zinc-400">
                {Math.round((hud.activeObjective.progress / hud.activeObjective.target) * 100)}%
              </span>
            </div>
            <p className="text-xs text-zinc-300 leading-snug">
              {hud.activeObjective.description}
            </p>
            <div className="h-1.5 w-full bg-zinc-800 rounded-sm overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-150"
                style={{
                  width: `${Math.min(
                    100,
                    (hud.activeObjective.progress / hud.activeObjective.target) * 100,
                  )}%`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Top Right: Controls / Squad / Kill Feed */}
      <div className="absolute top-4 right-4 flex flex-col items-end gap-2 max-w-xs">
        <div className="pointer-events-auto flex items-center gap-2">
          {hud.waveState === 'intermission' && (
            <button
              type="button"
              onClick={() => actionsRef.current?.skipIntermission()}
              className="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs transition-colors"
            >
              Start Wave Now
            </button>
          )}
          {(hud.nearWorkbench || hud.waveState === 'intermission') && (
            <button
              type="button"
              onClick={onOpenArmory}
              className="px-3 py-1.5 rounded bg-[#0C0F14]/90 hover:bg-zinc-800 border border-amber-500/40 text-amber-300 font-medium text-xs flex items-center gap-1.5 transition-colors"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Armory [B]
            </button>
          )}
          <button
            type="button"
            onClick={() => actionsRef.current?.togglePause()}
            className="p-2 rounded bg-[#0C0F14]/90 hover:bg-zinc-800 border border-white/10 text-zinc-200 transition-colors"
            aria-label="Pause Game"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>

        {mode === 'coop' && (
          <div className="bg-[#0C0F14]/90 border border-white/10 rounded-md px-3 py-2 w-60 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Squad · {roomCode}</span>
              <span className="tabular-nums">{hud.squad.length + 1}/4</span>
            </div>
            {hud.squad.map((mate) => (
              <div key={mate.id} className="flex items-center justify-between text-xs">
                <span className={mate.downed ? 'text-red-400 font-semibold' : 'text-zinc-200'}>
                  {mate.name} {mate.downed ? '(DOWN)' : ''}
                </span>
                <span className="font-mono-tabular text-zinc-400">{mate.hp} HP</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col items-end gap-1">
          {hud.killFeed.map((item) => (
            <div
              key={item.id}
              className={`px-2.5 py-1 rounded text-xs font-medium bg-[#0C0F14]/85 border border-white/10 ${
                item.tone === 'objective'
                  ? 'text-amber-300'
                  : item.tone === 'warn'
                    ? 'text-red-400'
                    : item.tone === 'coop'
                      ? 'text-emerald-300'
                      : 'text-zinc-200'
              }`}
            >
              {item.text}
            </div>
          ))}
        </div>
      </div>

      {/* Center Contextual Prompt */}
      {(hud.interactPrompt || hud.downed || (!hud.pointerLocked && !armoryOpen && !hud.paused)) && (
        <div className="absolute bottom-28 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
          {hud.downed && (
            <div className="px-4 py-2 rounded bg-red-950/95 border border-red-500/50 text-red-200 text-sm font-semibold tabular-nums">
              Critically Wounded · Bleedout in {hud.bleedoutSec}s
            </div>
          )}
          {hud.interactPrompt && (
            <div className="px-4 py-2 rounded bg-[#0C0F14]/95 border border-amber-500/40 text-amber-200 text-sm font-medium">
              {hud.interactPrompt}
            </div>
          )}
          {!hud.pointerLocked && !armoryOpen && !hud.paused && !hud.gameOver && (
            <div className="px-3.5 py-1.5 rounded bg-[#0C0F14]/90 border border-white/15 text-zinc-300 text-xs">
              Click viewport to lock mouse aim · WASD Move · F Flashlight · R Reload
            </div>
          )}
        </div>
      )}

      {/* Bottom Left: Vitals & Utility */}
      <div className="absolute bottom-4 left-4 bg-[#0C0F14]/90 border border-white/10 rounded-md p-3.5 w-72 space-y-2.5">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-zinc-300 font-medium">
              <Heart className="w-3.5 h-3.5 text-red-400" />
              Health
            </span>
            <span className="font-mono-tabular text-zinc-100 font-semibold">
              {hud.hp} / {hud.maxHp}
            </span>
          </div>
          <div className="h-2 bg-zinc-800 rounded-sm overflow-hidden">
            <div
              className="h-full bg-red-500 transition-all duration-100"
              style={{ width: `${(hud.hp / hud.maxHp) * 100}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className="flex items-center gap-1">
                <Shield className="w-3 h-3 text-indigo-400" /> Armor
              </span>
              <span className="font-mono-tabular text-zinc-200">{hud.armor}</span>
            </div>
            <div className="h-1.5 bg-zinc-800 rounded-sm overflow-hidden">
              <div
                className="h-full bg-indigo-400 transition-all duration-100"
                style={{ width: `${(hud.armor / hud.maxArmor) * 100}%` }}
              />
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Stamina</span>
              <span className="font-mono-tabular text-zinc-200">{hud.stamina}%</span>
            </div>
            <div className="h-1.5 bg-zinc-800 rounded-sm overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-100"
                style={{ width: `${(hud.stamina / hud.maxStamina) * 100}%` }}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1 border-t border-white/10 text-xs text-zinc-300 tabular-nums">
          <span>
            Scrap: <strong className="text-sky-400 font-mono-tabular">{hud.scrap}</strong>
          </span>
          <span>Medkits [Q]: {hud.medkits}</span>
          <span>Frags [G]: {hud.grenades}</span>
        </div>
      </div>

      {/* Bottom Right: Weapon & Ammo */}
      <div className="absolute bottom-4 right-4 bg-[#0C0F14]/90 border border-white/10 rounded-md p-3.5 w-72 space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs text-zinc-400">
              {activeSpec.name} · Mk.{activeState.level}
            </div>
            <div className="font-display text-2xl font-bold text-zinc-100 tabular-nums leading-tight">
              {activeState.mag}{' '}
              <span className="text-sm font-normal text-zinc-400">/ {activeState.reserve}</span>
            </div>
          </div>
          <div
            className={`p-2 rounded border ${
              hud.flashlightOn
                ? 'border-amber-400/50 text-amber-300 bg-amber-500/10'
                : 'border-white/10 text-zinc-500'
            }`}
          >
            <Flashlight className="w-4 h-4" />
          </div>
        </div>

        {hud.reloading && (
          <div className="space-y-1">
            <div className="text-xs text-amber-400">Reloading...</div>
            <div className="h-1.5 bg-zinc-800 rounded-sm overflow-hidden">
              <div
                className="h-full bg-amber-400"
                style={{ width: `${hud.reloadProgress * 100}%` }}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-white/10">
          {WEAPON_ORDER.map((wId, idx) => {
            const st = hud.weapons[wId];
            const isCurrent = hud.activeWeapon === wId;
            return (
              <div
                key={wId}
                className={`px-1.5 py-1 rounded text-center text-[11px] font-medium truncate ${
                  !st.unlocked
                    ? 'bg-zinc-900/60 text-zinc-600'
                    : isCurrent
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'bg-zinc-800/80 text-zinc-300'
                }`}
              >
                {idx + 1}. {WEAPONS[wId].shortName.split(' ')[0]}
              </div>
            );
          })}
        </div>
      </div>

      {/* Co-op Chat Box */}
      {mode === 'coop' && (
        <div className="pointer-events-auto absolute bottom-36 left-4 w-72 space-y-1.5">
          {hud.chatMessages.length > 0 && (
            <div className="bg-[#0C0F14]/85 border border-white/10 rounded p-2 space-y-1 max-h-28 overflow-y-auto">
              {hud.chatMessages.map((m) => (
                <div key={m.id} className="text-xs text-zinc-200 break-words">
                  <span className="text-amber-400 font-semibold">{m.sender}: </span>
                  {m.text}
                </div>
              ))}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatInput.trim()) return;
              actionsRef.current?.sendChat(chatInput);
              setChatInput('');
            }}
            className="flex gap-1"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Squad radio..."
              maxLength={120}
              className="flex-1 bg-[#0C0F14]/90 border border-white/15 rounded px-2.5 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs"
              aria-label="Send radio message"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Field Armory Modal [B] */}
      {armoryOpen && (
        <div className="pointer-events-auto absolute inset-0 bg-black/75 flex items-center justify-center p-4 z-30">
          <div className="bg-[#12161D] border border-white/15 rounded-lg max-w-2xl w-full p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h2 className="font-display text-xl font-bold text-zinc-100">
                  Field Armory & Supply Workbench
                </h2>
                <p className="text-xs text-zinc-400">
                  Available Scrap: <strong className="text-sky-400 font-mono-tabular">{hud.scrap}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onCloseArmory();
                  actionsRef.current?.resumePointerLock();
                }}
                className="px-3.5 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs"
              >
                Return to Combat
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {WEAPON_ORDER.map((wId: WeaponId) => {
                const spec = WEAPONS[wId];
                const st = hud.weapons[wId];
                return (
                  <div
                    key={wId}
                    className="bg-[#0C0F14] border border-white/10 rounded p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm text-zinc-100">{spec.name}</span>
                      <span className="text-xs font-mono-tabular text-zinc-400">
                        {st.unlocked ? `Mk.${st.level}` : 'Locked'}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-400 flex justify-between tabular-nums">
                      <span>DMG: {Math.round(spec.damage * (1 + (st.level - 1) * 0.25))}</span>
                      <span>
                        Ammo: {st.mag}/{st.reserve}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      {!st.unlocked ? (
                        <button
                          type="button"
                          disabled={hud.scrap < spec.unlockCost}
                          onClick={() => actionsRef.current?.unlockOrUpgradeWeapon(wId)}
                          className="flex-1 py-1.5 px-3 rounded bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 font-semibold text-xs"
                        >
                          Unlock ({spec.unlockCost} Scrap)
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={hud.scrap < spec.ammoCost || st.reserve >= spec.maxReserve}
                            onClick={() => actionsRef.current?.buyAmmo(wId)}
                            className="flex-1 py-1.5 px-2.5 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 text-xs font-medium"
                          >
                            +Ammo ({spec.ammoCost})
                          </button>
                          <button
                            type="button"
                            disabled={st.level >= 3 || hud.scrap < spec.upgradeCost}
                            onClick={() => actionsRef.current?.unlockOrUpgradeWeapon(wId)}
                            className="flex-1 py-1.5 px-2.5 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-medium flex items-center justify-center gap-1"
                          >
                            <Wrench className="w-3 h-3" />
                            {st.level >= 3 ? 'Maxed' : `Mk.${st.level + 1} (${spec.upgradeCost})`}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2 border-t border-white/10">
              <button
                type="button"
                disabled={hud.scrap < 45 || hud.armor >= hud.maxArmor}
                onClick={() => actionsRef.current?.buyArmor()}
                className="py-2 px-3 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium text-zinc-100"
              >
                +50 Kevlar Armor (45)
              </button>
              <button
                type="button"
                disabled={hud.scrap < 40 || hud.medkits >= 4}
                onClick={() => actionsRef.current?.buyMedkit()}
                className="py-2 px-3 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium text-zinc-100"
              >
                +1 Field Medkit (40)
              </button>
              <button
                type="button"
                disabled={hud.scrap < 35 || hud.grenades >= 5}
                onClick={() => actionsRef.current?.buyGrenade()}
                className="py-2 px-3 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium text-zinc-100"
              >
                +1 Frag Grenade (35)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause Overlay [P] */}
      {hud.paused && !hud.gameOver && (
        <div className="pointer-events-auto absolute inset-0 bg-black/80 flex items-center justify-center p-4 z-30">
          <div className="bg-[#12161D] border border-white/15 rounded-lg max-w-md w-full p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-zinc-100">Mission Paused</h2>
              <Crosshair className="w-5 h-5 text-amber-400" />
            </div>

            <div className="space-y-2 text-xs text-zinc-300 bg-[#0C0F14] p-3.5 rounded border border-white/10">
              <div className="flex justify-between"><span>Move / Sprint</span><span className="font-mono-tabular">WASD / Shift</span></div>
              <div className="flex justify-between"><span>Fire / Reload</span><span className="font-mono-tabular">Click / R</span></div>
              <div className="flex justify-between"><span>Weapons 1–4</span><span className="font-mono-tabular">Keys 1–4</span></div>
              <div className="flex justify-between"><span>Flashlight / Frag / Heal</span><span className="font-mono-tabular">F / G / Q</span></div>
              <div className="flex justify-between"><span>Interact / Armory</span><span className="font-mono-tabular">E / B</span></div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-300">
                <span>Master Audio Volume</span>
                <button
                  type="button"
                  onClick={toggleMute}
                  className="flex items-center gap-1 text-zinc-300 hover:text-white"
                >
                  {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
                  {muted ? 'Muted' : `${Math.round(volume * 100)}%`}
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => actionsRef.current?.resumePointerLock()}
                className="w-full py-2.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4" />
                Resume Mission
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => actionsRef.current?.extractNow()}
                  className="py-2 rounded bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-semibold"
                >
                  Extract & Save Score
                </button>
                <button
                  type="button"
                  onClick={onAbortMatch}
                  className="py-2 rounded bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-red-300 text-xs font-semibold"
                >
                  Abort to Lobby
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
