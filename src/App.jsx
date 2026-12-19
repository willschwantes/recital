import { useCallback, useState } from 'react'
import LivestreamView from './components/LivestreamView.jsx'
import presentationContent from './presentation-content.json'
import {
  getPresentationStageAtTime,
  maximumPresentationStage,
} from './presentationStages.js'

function ExperienceSelection({ onSelect }) {
  return (
    <main className="experience-selection">
      <div className="experience-selection-content">
        <h1>Choose your experience</h1>
        <div className="experience-selection-options">
          <button
            className="set-navigation-button experience-choice-button"
            onClick={() => onSelect('full')}
            type="button"
          >
            The Full Experience
          </button>
          <button
            className="set-navigation-button experience-choice-button"
            onClick={() => onSelect('jump')}
            type="button"
          >
            I Just Want To Jump Around
          </button>
        </div>
      </div>
    </main>
  )
}

export default function App() {
  const [experienceMode, setExperienceMode] = useState(null)
  const [presentationStage, setPresentationStage] = useState(maximumPresentationStage)
  const [videoStage, setVideoStage] = useState(0)

  const handleVideoTimeUpdate = useCallback((seconds) => {
    const stage = getPresentationStageAtTime(seconds)
    setVideoStage(stage)
    if (experienceMode === 'full') {
      setPresentationStage(stage)
    }
  }, [experienceMode])

  function chooseExperience(mode) {
    setExperienceMode(mode)
    setPresentationStage(mode === 'full' ? 0 : maximumPresentationStage)
    setVideoStage(0)
  }

  if (!experienceMode) {
    return <ExperienceSelection onSelect={chooseExperience} />
  }

  return (
    <LivestreamView
      videoSrc="https://www.youtube.com/live/kAsZNQ_VNLg?si=uppgTzv3E3Pknq07&t=14m55s"
      stage={presentationStage}
      themeStage={experienceMode === 'jump' ? videoStage : presentationStage}
      content={presentationContent}
      experienceMode={experienceMode}
      onVideoTimeUpdate={handleVideoTimeUpdate}
    />
  )
}
