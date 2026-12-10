import { useState } from 'react'

const STEPS = [
  {
    icon: '🏙',
    title: 'This city is the room',
    text: 'Every tower is a person here tonight. Tap any tower to see what they build and who they want to meet.',
  },
  {
    icon: '🏗',
    title: 'Raise your tower',
    text: 'Say what you build and who you are looking for: a co-founder, a designer, an investor. Hang your logo on it: it is your ad on the big screen.',
  },
  {
    icon: '🧭',
    title: 'Find your 3 people',
    text: 'The Meet tab picks 3 people worth finding, matched by meaning. Send them a 💬 message: "where are you?"',
  },
  {
    icon: '🤝',
    title: 'Met them? Scan their QR',
    text: 'Scan the QR in their Me tab with your camera. A glowing bridge joins your towers, both grow a floor, and you get +2 likes.',
  },
  {
    icon: '👑',
    title: 'Grow the tallest tower',
    text: 'Likes add floors. You start with 3 and earn 2 more for every person you meet. The tallest tower wears the crown.',
  },
]

/** First-run walkthrough. Shown once; the ? button opens it again. */
export function Guide({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0)
  const step = STEPS[i]
  const last = i === STEPS.length - 1
  return (
    <div className="guide" role="dialog" aria-modal="true" aria-label="How SupaCity works">
      <div className="guide-card">
        <button className="x" onClick={onClose} aria-label="Skip guide">×</button>
        <div className="guide-icon">{step.icon}</div>
        <h2>{step.title}</h2>
        <p>{step.text}</p>
        <div className="dots">
          {STEPS.map((_, n) => (
            <button key={n} className={n === i ? 'dot on' : 'dot'} onClick={() => setI(n)} aria-label={`Step ${n + 1}`} />
          ))}
        </div>
        <div className="row">
          {i > 0 && <button className="ghost" onClick={() => setI(i - 1)}>Back</button>}
          <button onClick={() => (last ? onClose() : setI(i + 1))}>{last ? "Let's go" : 'Next'}</button>
        </div>
        {!last && <button className="skip" onClick={onClose}>Skip</button>}
      </div>
    </div>
  )
}
