import { useCallback, useEffect, useRef, useState } from 'react'
import { Game, type Hud, type Input } from './game/engine'

const FACE = (n: string) => `${import.meta.env.BASE_URL}faces/${n}.png`
const pad = (n: number, l: number) => String(n).padStart(l, '0')

const INITIAL: Hud = { score: 0, coins: 0, lives: 3, time: 200, status: 'title', best: 0, shield: false }

/**
 * Full-screen gesture surface (no on-screen buttons):
 *  - Left half : touch and drag left/right to move (drag further to run)
 *  - Right half: tap to jump (hold to jump higher)
 *  - Two fingers on the right half: pause
 */
function TouchSurface({ game, onPause }: { game: React.RefObject<Game | null>; onPause: () => void }) {
  const moves = useRef(new Map<number, { x0: number }>())
  const jumps = useRef(new Set<number>())
  const DEAD = 14
  const RUN = 64
  const STICK = 96

  const apply = (id: number, x: number) => {
    const g = game.current
    const m = moves.current.get(id)
    if (!g || !m) return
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
    if (e.clientX - rect.left < rect.width / 2) {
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
        <div className="w-1/2 text-center">◀ DRAG TO MOVE ▶<br /><span className="text-white/60">FAR = RUN</span></div>
        <div className="w-1/2 text-center">TAP TO JUMP<br /><span className="text-white/60">2 FINGERS = PAUSE</span></div>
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
function Btn({ children }: { children: React.ReactNode }) {
  return (
    <div className="blink rounded-md border-b-4 border-red-900 bg-red-500 px-[1.4em] py-[0.8em] text-[clamp(10px,2.4vmin,18px)] text-white shadow-lg">
      {children}
    </div>
  )
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<Game | null>(null)
  const [hud, setHud] = useState<Hud>(INITIAL)
  const [muted, setMuted] = useState(false)
  const touch = typeof window !== 'undefined' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window)

  useEffect(() => {
    const g = new Game(canvasRef.current!, setHud)
    gameRef.current = g
    return () => {
      g.destroy()
      gameRef.current = null
    }
  }, [])

  const act = useCallback(() => {
    const g = gameRef.current
    if (!g) return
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
      return !m
    })
  }

  const playing = hud.status === 'playing' || hud.status === 'dying' || hud.status === 'sliding'
  const hudText = 'text-[clamp(7px,1.9vmin,14px)] leading-tight text-white drop-shadow-[2px_2px_0_rgba(0,0,0,0.7)]'

  return (
    <div className="flex h-full w-full items-center justify-center bg-slate-950">
      <div
        className="relative overflow-hidden bg-sky-400 shadow-2xl"
        style={{ width: 'min(100vw, calc(100dvh * 640 / 352))', aspectRatio: '640 / 352' }}
      >
        <canvas ref={canvasRef} className="h-full w-full" />

        {/* HUD */}
        {hud.status !== 'title' && (
          <div className={`pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between px-[3%] pt-[1.8%] font-pixel ${hudText}`}>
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

        {/* Screens */}
        {hud.status === 'title' && (
          <Panel onTap={act}>
            <img src={FACE('idle')} alt="" className="h-[26%] rounded-full border-4 border-white shadow-xl" />
            <h1 className="text-[clamp(18px,6vmin,44px)] leading-none text-amber-300 drop-shadow-[4px_4px_0_#b91c1c]">
              MUSU MARIO
            </h1>
            <Btn>{touch ? 'TAP TO START' : 'PRESS START'}</Btn>
            {hud.best > 0 && <p className="text-[clamp(7px,1.8vmin,12px)] text-amber-200">BEST {pad(hud.best, 6)}</p>}
            <p className="text-[clamp(6px,1.5vmin,10px)] leading-relaxed text-slate-300">
              {touch ? 'DRAG LEFT SIDE TO MOVE · TAP RIGHT SIDE TO JUMP' : 'ARROWS / WASD MOVE · SPACE JUMP · SHIFT RUN · P PAUSE'}
            </p>
          </Panel>
        )}

        {hud.status === 'paused' && (
          <Panel onTap={act}>
            <h2 className="text-[clamp(14px,4.5vmin,32px)]">PAUSED</h2>
            <Btn>RESUME</Btn>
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
