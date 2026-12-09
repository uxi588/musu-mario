import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Game, type Hud, type Input } from './game/engine'
import {
  dragThresholds,
  resetProgress,
  saveSettings,
  settings,
  stats,
  type Sensitivity,
} from './game/settings'

const FACE = (n: string) => `${import.meta.env.BASE_URL}faces/${n}.png`
const pad = (n: number, l: number) => String(n).padStart(l, '0')

const INITIAL: Hud = { score: 0, coins: 0, lives: 3, time: 200, status: 'title', best: 0, shield: false }

/**
 * Full-screen gesture surface (no on-screen buttons):
 *  - Left half : touch and drag left/right to move (drag further to run)
 *  - Right half: tap to jump (hold to jump higher)
 *  - Two fingers on the jump half: pause
 *  (halves are swapped in left-handed mode)
 */
function TouchSurface({ game, onPause }: { game: React.RefObject<Game | null>; onPause: () => void }) {
  const moves = useRef(new Map<number, { x0: number }>())
  const jumps = useRef(new Set<number>())
  const apply = (id: number, x: number) => {
    const g = game.current
    const m = moves.current.get(id)
    if (!g || !m) return
    const { dead: DEAD, run: RUN, stick: STICK } = dragThresholds()
    let dx = x - m.x0
    if (dx > STICK) { m.x0 = x - STICK; dx = STICK }
    if (dx < -STICK) { m.x0 = x + STICK; dx = -STICK }
    g.input.left = dx < -DEAD
    g.input.right = dx > DEAD
    g.input.run = Math.abs(dx) > RUN
  }

  const releaseMove = () => {
    const g = game.current
    if (!g) return
    g.input.left = false
    g.input.right = false
    g.input.run = false
  }

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const g = game.current
    if (!g) return
    const rect = e.currentTarget.getBoundingClientRect()
    const onLeft = e.clientX - rect.left < rect.width / 2
    if (onLeft !== settings.leftHanded) {
      moves.current.set(e.pointerId, { x0: e.clientX })
    } else {
      if (jumps.current.size > 0) {
        // second finger on the jump side = pause
        jumps.current.clear()
        g.input.jump = false
        onPause()
        return
      }
      jumps.current.add(e.pointerId)
      g.input.jump = true
    }
  }

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (moves.current.has(e.pointerId)) apply(e.pointerId, e.clientX)
  }

  const onEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = game.current
    if (moves.current.delete(e.pointerId)) releaseMove()
    if (jumps.current.delete(e.pointerId) && g && jumps.current.size === 0) g.input.jump = false
  }

  return (
    <div
      className="absolute inset-0 z-10 touch-none"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onEnd}
      onPointerCancel={onEnd}
      onLostPointerCapture={onEnd}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="touch-hint pointer-events-none absolute inset-x-0 bottom-[6%] flex font-pixel text-[clamp(7px,1.8vmin,12px)] text-white/90 drop-shadow-[2px_2px_0_rgba(0,0,0,0.7)]">
        <div className="w-1/2 text-center">
          {settings.leftHanded ? <>TAP TO JUMP<br /><span className="text-white/60">2 FINGERS = PAUSE</span></> : <>◀ DRAG TO MOVE ▶<br /><span className="text-white/60">FAR = RUN</span></>}
        </div>
        <div className="w-1/2 text-center">
          {settings.leftHanded ? <>◀ DRAG TO MOVE ▶<br /><span className="text-white/60">FAR = RUN</span></> : <>TAP TO JUMP<br /><span className="text-white/60">2 FINGERS = PAUSE</span></>}
        </div>
      </div>
    </div>
  )
}

function Panel({ children, onTap }: { children: React.ReactNode; onTap: () => void }) {
  return (
    <div
      onClick={onTap}
      className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-[3%] bg-slate-950/70 text-center font-pixel text-white backdrop-blur-[2px]">
      {children}
    </div>
  )
}

// Label only: the whole Panel is tappable, so no separate button handler is needed.
function SettingsLink({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        onOpen()
      }}
      className="rounded border-2 border-white/40 bg-white/10 px-[1.2em] py-[0.6em] text-[clamp(7px,1.8vmin,12px)] text-white active:bg-white/30"
    >
      SETTINGS
    </button>
  )
}

interface InstallEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: string }>
}

const isNative = () => Capacitor.isNativePlatform()
const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true)
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)

function exitApp() {
  if (isNative()) void CapApp.exitApp()
  else window.close()
}

function MenuButton({ label, onClick, tone = 'neutral' }: { label: string; onClick: () => void; tone?: 'neutral' | 'danger' | 'good' }) {
  const colors = {
    neutral: 'border-white/40 bg-white/10 active:bg-white/30',
    danger: 'border-red-400/70 bg-red-700/40 active:bg-red-600/70',
    good: 'border-emerald-300/70 bg-emerald-600/40 active:bg-emerald-500/70',
  }[tone]
  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className={`rounded border-2 px-[1.2em] py-[0.6em] text-[clamp(7px,1.8vmin,12px)] text-white ${colors}`}
    >
      {label}
    </button>
  )
}

function ExitButton() {
  const [armed, setArmed] = useState(false)
  if (!isNative() && !isStandalone()) return null
  return (
    <MenuButton
      tone="danger"
      label={armed ? 'TAP AGAIN TO EXIT' : 'EXIT GAME'}
      onClick={() => {
        if (armed) exitApp()
        else {
          setArmed(true)
          setTimeout(() => setArmed(false), 2500)
        }
      }}
    />
  )
}

function InstallButton({ prompt }: { prompt: InstallEvent | null }) {
  const [hint, setHint] = useState(false)
  if (isNative() || isStandalone() || (!prompt && !isIOS())) return null
  return (
    <>
      <MenuButton
        tone="good"
        label="INSTALL APP"
        onClick={() => {
          if (prompt) void prompt.prompt()
          else setHint(true)
        }}
      />
      {hint && (
        <p className="max-w-[80%] text-[clamp(6px,1.5vmin,10px)] leading-relaxed text-emerald-200">
          TAP THE SHARE ICON, THEN "ADD TO HOME SCREEN"
        </p>
      )}
    </>
  )
}

function Btn({ children }: { children: React.ReactNode }) {
  return (
    <div className="blink rounded-md border-b-4 border-red-900 bg-red-500 px-[1.4em] py-[0.8em] text-[clamp(10px,2.4vmin,18px)] text-white shadow-lg">
      {children}
    </div>
  )
}

const LEVELS = [0, 0.25, 0.5, 0.75, 1]
const nextLevel = (v: number) => LEVELS.find((l) => l > v + 0.001) ?? 0
const SENS: Sensitivity[] = ['low', 'medium', 'high']
const fmtTime = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}H ${Math.floor((s % 3600) / 60)}M` : `${Math.floor(s / 60)}M ${s % 60}S`)

function Row({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center justify-between gap-2 rounded border-b-2 border-slate-700 bg-slate-800/80 px-[0.8em] py-[0.55em] text-left active:bg-slate-600"
    >
      <span>{label}</span>
      <span className="text-amber-300">{value}</span>
    </button>
  )
}

function SettingsScreen({ game, onClose }: { game: React.RefObject<Game | null>; onClose: () => void }) {
  const [, force] = useState(0)
  const [confirm, setConfirm] = useState(false)
  const native = Capacitor.isNativePlatform()
  const canFullscreen = !native && typeof document !== 'undefined' && document.fullscreenEnabled

  const change = (fn: () => void) => {
    fn()
    saveSettings()
    game.current?.sfx.applySettings()
    force((n) => n + 1)
  }
  const pct = (v: number) => `${Math.round(v * 100)}%`

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-slate-950/95 p-[3%] font-pixel text-[clamp(6px,1.7vmin,11px)] text-white">
      <h2 className="mb-[1.5%] text-center text-[clamp(10px,3vmin,22px)] text-amber-300">SETTINGS</h2>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-x-[3%] gap-y-[1.2%] overflow-hidden">
        <div className="flex flex-col gap-[1.2vmin]">
          <Row label="MUSIC" value={pct(settings.music)} onClick={() => change(() => (settings.music = nextLevel(settings.music)))} />
          <Row label="EFFECTS" value={pct(settings.sfx)} onClick={() => change(() => (settings.sfx = nextLevel(settings.sfx)))} />
          <Row label="MUTE ALL" value={settings.muted ? 'ON' : 'OFF'} onClick={() => change(() => (settings.muted = !settings.muted))} />
          <Row label="FUNNY VOICES" value={settings.voice ? 'ON' : 'OFF'} onClick={() => change(() => (settings.voice = !settings.voice))} />
          <Row
            label="VIBRATION"
            value={settings.haptics ? 'ON' : 'OFF'}
            onClick={() =>
              change(() => {
                settings.haptics = !settings.haptics
                if (settings.haptics) navigator.vibrate?.(40)
              })
            }
          />
          <Row label="LEFT-HANDED" value={settings.leftHanded ? 'ON' : 'OFF'} onClick={() => change(() => (settings.leftHanded = !settings.leftHanded))} />
          <Row
            label="TOUCH SENSITIVITY"
            value={settings.sensitivity.toUpperCase()}
            onClick={() => change(() => (settings.sensitivity = SENS[(SENS.indexOf(settings.sensitivity) + 1) % SENS.length]))}
          />
          {canFullscreen && (
            <Row
              label="FULLSCREEN"
              value={document.fullscreenElement ? 'ON' : 'OFF'}
              onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen()
                else void document.documentElement.requestFullscreen?.().catch(() => {})
                setTimeout(() => force((n) => n + 1), 300)
              }}
            />
          )}
        </div>
        <div className="flex flex-col gap-[1.2vmin]">
          <div className="rounded bg-slate-800/80 px-[0.8em] py-[0.6em] leading-[1.9]">
            <div className="mb-1 text-amber-300">YOUR PROGRESS (SAVED)</div>
            <div className="flex justify-between"><span>BEST SCORE</span><span>{pad(game.current?.bestScore ?? 0, 6)}</span></div>
            <div className="flex justify-between"><span>GAMES PLAYED</span><span>{stats.games}</span></div>
            <div className="flex justify-between"><span>LEVELS CLEARED</span><span>{stats.wins}</span></div>
            <div className="flex justify-between"><span>DEATHS</span><span>{stats.deaths}</span></div>
            <div className="flex justify-between"><span>COINS COLLECTED</span><span>{stats.coins}</span></div>
            <div className="flex justify-between"><span>ENEMIES STOMPED</span><span>{stats.stomps}</span></div>
            <div className="flex justify-between"><span>TIME PLAYED</span><span>{fmtTime(stats.playSeconds)}</span></div>
          </div>
          <button
            onClick={() => {
              if (!confirm) return setConfirm(true)
              resetProgress()
              game.current?.resetBest()
              setConfirm(false)
              force((n) => n + 1)
            }}
            className={`rounded border-b-2 px-[0.8em] py-[0.55em] ${confirm ? 'border-red-900 bg-red-600' : 'border-slate-700 bg-slate-800/80'}`}
          >
            {confirm ? 'TAP AGAIN TO CONFIRM' : 'RESET PROGRESS'}
          </button>
        </div>
      </div>
      <button
        onClick={onClose}
        className="mx-auto mt-[1.5%] rounded-md border-b-4 border-red-900 bg-red-500 px-[2em] py-[0.7em] text-[clamp(8px,2.2vmin,16px)] active:translate-y-0.5"
      >
        BACK
      </button>
    </div>
  )
}
export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<Game | null>(null)
  const [hud, setHud] = useState<Hud>(INITIAL)
  const [muted, setMuted] = useState(settings.muted)
  const [showSettings, setShowSettings] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<InstallEvent | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const settingsOpen = useRef(false)
  settingsOpen.current = showSettings
  const touch = typeof window !== 'undefined' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window)

  useEffect(() => {
    const g = new Game(canvasRef.current!, setHud)
    gameRef.current = g
    g.sfx.applySettings()
    // Fill the whole screen: match the world's visible width to the stage's aspect ratio.
    const stage = stageRef.current!
    const fit = () => {
      if (stage.clientHeight > 0) g.resize(stage.clientWidth / stage.clientHeight)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(stage)
    return () => {
      ro.disconnect()
      g.destroy()
      gameRef.current = null
    }
  }, [])

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as InstallEvent)
    }
    const onInstalled = () => setInstallPrompt(null)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  // Android back button: close settings -> pause -> exit
  useEffect(() => {
    if (!isNative()) return
    const sub = CapApp.addListener('backButton', () => {
      const g = gameRef.current
      if (settingsOpen.current) setShowSettings(false)
      else if (g && g.status === 'playing') g.pause()
      else exitApp()
    })
    return () => {
      void sub.then((s) => s.remove())
    }
  }, [])

  const act = useCallback(() => {
    const g = gameRef.current
    if (!g || settingsOpen.current) return
    if (g.status === 'title' || g.status === 'gameover' || g.status === 'won') g.start()
    else if (g.status === 'paused') g.resume()
  }, [])

  useEffect(() => {
    const map: Record<string, keyof Input> = {
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right',
      ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', KeyZ: 'jump',
      ShiftLeft: 'run', ShiftRight: 'run', KeyX: 'run',
    }
    const down = (e: KeyboardEvent) => {
      const g = gameRef.current
      if (!g) return
      if (e.code === 'Escape' && settingsOpen.current) {
        setShowSettings(false)
        return
      }
      if (settingsOpen.current) return
      if (map[e.code]) {
        g.input[map[e.code]] = true
        e.preventDefault()
      }
      if (e.repeat) return
      if (e.code === 'Enter') act()
      if (e.code === 'KeyP' || e.code === 'Escape') g.togglePause()
      if (e.code === 'KeyM') toggleMute()
    }
    const up = (e: KeyboardEvent) => {
      const g = gameRef.current
      if (g && map[e.code]) g.input[map[e.code]] = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [act])

  const toggleMute = () => {
    setMuted((m) => {
      gameRef.current?.setMuted(!m)
      settings.muted = !m
      saveSettings()
      return !m
    })
  }

  const playing = hud.status === 'playing' || hud.status === 'dying' || hud.status === 'sliding'
  const hudText = 'text-[clamp(7px,1.9vmin,14px)] leading-tight text-white drop-shadow-[2px_2px_0_rgba(0,0,0,0.7)]'

  return (
    <div className="h-full w-full bg-slate-950">
      <div ref={stageRef} className="relative h-full w-full overflow-hidden bg-sky-400">
        <canvas ref={canvasRef} className="h-full w-full" />

        {/* HUD */}
        {hud.status !== 'title' && (
          <div style={{ paddingLeft: 'max(3%, env(safe-area-inset-left))', paddingRight: 'max(3%, env(safe-area-inset-right))' }}
            className={`pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between pt-[1.8%] font-pixel ${hudText}`}>
            <div>
              <div className="text-amber-300">MUSU</div>
              <div>{pad(hud.score, 6)}</div>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-block h-[1.6em] w-[1.1em] rounded-full border-2 border-amber-600 bg-amber-300" />
              <span>x{pad(hud.coins, 2)}</span>
            </div>
            <div className="flex items-center gap-2">
              <img src={FACE('idle')} alt="" className="h-[2em] w-[2em] rounded-full border border-black" />
              <span>x{hud.lives}</span>
              {hud.shield && <span className="text-cyan-300">◉</span>}
            </div>
            <div className="text-right">
              <div className="text-amber-300">TIME</div>
              <div className={hud.time < 30 ? 'text-red-400' : ''}>{pad(hud.time, 3)}</div>
            </div>
          </div>
        )}

        {playing && !touch && (
          <div className="absolute right-[2.5%] bottom-[3%] z-10 flex gap-2">
            <button
              onClick={toggleMute}
              className="font-pixel rounded bg-black/40 px-2 py-1 text-[10px] text-white"
              aria-label="sound"
            >
              {muted ? 'SND OFF' : 'SND ON'}
            </button>
            <button
              onClick={() => gameRef.current?.pause()}
              className="font-pixel rounded bg-black/40 px-2 py-1 text-[10px] text-white"
              aria-label="pause"
            >
              II
            </button>
          </div>
        )}

        {/* Touch controls */}
        {touch && playing && <TouchSurface game={gameRef} onPause={() => gameRef.current?.pause()} />}

        {/* Rotate hint (portrait phones) */}
        {touch && (
          <div className="portrait-only absolute inset-0 z-30 flex-col items-center justify-center gap-4 bg-slate-950 text-center font-pixel text-[12px] leading-loose text-white">
            <div className="text-4xl">⟳</div>
            ROTATE YOUR PHONE<br />TO PLAY
          </div>
        )}

        {showSettings && <SettingsScreen game={gameRef} onClose={() => setShowSettings(false)} />}

        {/* Screens */}
        {hud.status === 'title' && (
          <Panel onTap={act}>
            <img src={FACE('idle')} alt="" className="h-[26%] rounded-full border-4 border-white shadow-xl" />
            <h1 className="text-[clamp(18px,6vmin,44px)] leading-none text-amber-300 drop-shadow-[4px_4px_0_#b91c1c]">
              MUSU MARIO
            </h1>
            <Btn>{touch ? 'TAP TO START' : 'PRESS START'}</Btn>
            {hud.best > 0 && <p className="text-[clamp(7px,1.8vmin,12px)] text-amber-200">BEST {pad(hud.best, 6)}</p>}
            <div className="flex flex-wrap items-center justify-center gap-[2vmin]">
              <SettingsLink onOpen={() => setShowSettings(true)} />
              <InstallButton prompt={installPrompt} />
              <ExitButton />
            </div>
            <p className="text-[clamp(6px,1.5vmin,10px)] leading-relaxed text-slate-300">
              {touch ? 'DRAG LEFT SIDE TO MOVE · TAP RIGHT SIDE TO JUMP' : 'ARROWS / WASD MOVE · SPACE JUMP · SHIFT RUN · P PAUSE'}
            </p>
          </Panel>
        )}

        {hud.status === 'paused' && (
          <Panel onTap={act}>
            <h2 className="text-[clamp(14px,4.5vmin,32px)]">PAUSED</h2>
            <Btn>RESUME</Btn>
            <div className="flex flex-wrap items-center justify-center gap-[2vmin]">
              <SettingsLink onOpen={() => setShowSettings(true)} />
              <ExitButton />
            </div>
          </Panel>
        )}

        {hud.status === 'gameover' && (
          <Panel onTap={act}>
            <img src={FACE('lose')} alt="" className="h-[26%] rounded-full border-4 border-red-400 shadow-xl" />
            <h2 className="text-[clamp(14px,5vmin,36px)] text-red-400">GAME OVER</h2>
            <p className="text-[clamp(8px,2vmin,14px)]">SCORE {pad(hud.score, 6)}</p>
            <p className="text-[clamp(7px,1.8vmin,12px)] text-amber-200">BEST {pad(hud.best, 6)}</p>
            <Btn>TRY AGAIN</Btn>
          </Panel>
        )}

        {hud.status === 'won' && (
          <Panel onTap={act}>
            <img src={FACE('win')} alt="" className="h-[26%] rounded-full border-4 border-amber-300 shadow-xl" />
            <h2 className="text-[clamp(14px,5vmin,36px)] text-amber-300">LEVEL CLEAR!</h2>
            <p className="text-[clamp(8px,2vmin,14px)]">SCORE {pad(hud.score, 6)}</p>
            <p className="text-[clamp(7px,1.8vmin,12px)]">COINS {hud.coins} · BEST {pad(hud.best, 6)}</p>
            <Btn>PLAY AGAIN</Btn>
          </Panel>
        )}
      </div>
    </div>
  )
}
