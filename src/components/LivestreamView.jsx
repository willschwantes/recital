import './LivestreamView.css'
import { useEffect, useRef, useState } from 'react'
import {
  getTimestampForStage,
  presentationSets,
  presentationSongs,
} from '../presentationStages.js'

let youtubeApiPromise

function getYouTubeStartSeconds(source) {
  if (!source) return 0

  try {
    const timestamp = new URL(source).searchParams.get('t')
    if (!timestamp) return 0

    if (/^\d+$/.test(timestamp)) return Number(timestamp)

    const parts = timestamp.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/)
    if (!parts) return 0

    const [, hours = 0, minutes = 0, seconds = 0] = parts
    return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)
  } catch {
    return 0
  }
}

function getYouTubeEmbedUrl(source) {
  if (!source) return null

  try {
    const url = new URL(source)
    const hostname = url.hostname.replace(/^www\./, '')
    const pathParts = url.pathname.split('/').filter(Boolean)
    let videoId = null

    if (hostname === 'youtu.be') {
      videoId = pathParts[0]
    } else if (hostname === 'youtube.com' || hostname === 'youtube-nocookie.com') {
      videoId = url.searchParams.get('v')
        || (['embed', 'live', 'shorts'].includes(pathParts[0]) ? pathParts[1] : null)
    }

    if (!videoId || !/^[\w-]{11}$/.test(videoId)) return null

    const startSeconds = getYouTubeStartSeconds(source)
    const parameters = new URLSearchParams({
      autoplay: '1',
      controls: '1',
      enablejsapi: '1',
      mute: '0',
      playsinline: '1',
      rel: '0',
      origin: window.location.origin,
    })
    if (startSeconds > 0) parameters.set('start', String(startSeconds))

    return `https://www.youtube.com/embed/${videoId}?${parameters}`
  } catch {
    return null
  }
}

function loadYouTubeIframeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (youtubeApiPromise) return youtubeApiPromise

  youtubeApiPromise = new Promise((resolve, reject) => {
    const previousCallback = window.onYouTubeIframeAPIReady
    const script = document.createElement('script')
    const timeoutId = window.setTimeout(() => {
      reject(new Error('Timed out while loading the YouTube player API.'))
    }, 15000)

    script.src = 'https://www.youtube.com/iframe_api'
    script.async = true
    script.onerror = () => {
      window.clearTimeout(timeoutId)
      reject(new Error('Unable to load the YouTube player API.'))
    }
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId)
      previousCallback?.()
      resolve(window.YT)
    }
    document.head.appendChild(script)
  })

  return youtubeApiPromise
}

const rainbowTransitionStage = 10
const thankYouStage = 14
const setJumpTitles = {
  I: 'I. INSPIRATION',
  II: 'II. CREATION',
  III: "III. WRITER'S BLOCK",
  IV: 'IV. SUPPORT',
  V: 'V. THE IDEA, FULLY REALIZED',
}

function toTitleCase(text) {
  return text.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, separator, letter) => (
    `${separator}${letter.toUpperCase()}`
  ))
}

function getReleasedSets(content, stage) {
  const sets = new Map()

  for (const item of content) {
    if (
      item?.type !== 'paragraph'
      || item.releaseStage > stage
      || typeof item.setNumber !== 'string'
      || typeof item.setTitle !== 'string'
      || !Number.isInteger(item.sectionIndex)
      || item.sectionIndex < 0
      || typeof item.text !== 'string'
    ) {
      continue
    }

    let set = sets.get(item.setNumber)
    if (!set) {
      set = { number: item.setNumber, title: item.setTitle, sections: [] }
      sets.set(item.setNumber, set)
    }

    set.sections[item.sectionIndex] ??= { paragraphs: [] }
    set.sections[item.sectionIndex].paragraphs.push({
      text: item.text,
      releaseStage: item.releaseStage,
      bilingualLyrics: Array.isArray(item.bilingualLyrics) ? item.bilingualLyrics : null,
    })
  }

  return [...sets.values()].map((set) => ({
    ...set,
    sections: set.sections.filter(Boolean),
  }))
}

export default function LivestreamView({
  videoSrc,
  stage,
  themeStage,
  content,
  experienceMode,
  onVideoTimeUpdate,
}) {
  const youtubeEmbedUrl = getYouTubeEmbedUrl(videoSrc)
  const youtubeStartSeconds = getYouTubeStartSeconds(videoSrc)
  const youtubeApiPlayerRef = useRef(null)
  const youtubePlayerContainerRef = useRef(null)
  const videoPlayerRef = useRef(null)
  const [youtubePlayerReady, setYoutubePlayerReady] = useState(false)
  const [videoStageError, setVideoStageError] = useState(null)
  const visibleSets = getReleasedSets(content, stage)
  const latestRevealedSet = visibleSets[visibleSets.length - 1]
  const welcomeContent = content.find((item) => item?.type === 'welcome' && item.releaseStage <= stage)
  const thankYouContent = content.find((item) => item?.type === 'thank-you' && item.releaseStage <= stage)
  const welcomePage = welcomeContent
    ? [{ ...welcomeContent, id: 'welcome', type: 'welcome' }]
    : []
  const thankYouPage = stage >= thankYouStage && thankYouContent
    ? [{ ...thankYouContent, id: 'thank-you', type: 'thank-you' }]
    : []
  const pages = welcomeContent
    ? [
        ...welcomePage,
        ...visibleSets.map((set) => ({ ...set, id: set.number, type: 'set' })),
        ...thankYouPage,
      ]
    : visibleSets.map((set) => ({ ...set, id: set.number, type: 'set' }))
  const latestPageId = stage >= thankYouStage
    && thankYouContent
    ? 'thank-you'
    : latestRevealedSet?.number ?? (welcomePage.length ? 'welcome' : null)
  const [activePageId, setActivePageId] = useState('welcome')
  const [livestreamVisible, setLivestreamVisible] = useState(true)
  const activePage = pages.find((page) => page.id === activePageId) ?? pages[pages.length - 1]
  const activePageIndex = pages.indexOf(activePage)
  const activeSet = activePage?.type === 'set' ? activePage : null

  useEffect(() => {
    if (experienceMode === 'full' && latestPageId) {
      setActivePageId(latestPageId)
    }
  }, [experienceMode, latestPageId])

  useEffect(() => {
    if (!youtubeEmbedUrl || !youtubePlayerContainerRef.current) {
      return undefined
    }

    let active = true
    let intervalId
    let player

    loadYouTubeIframeApi()
      .then((youtubeApi) => {
        if (!active) return

        const videoId = new URL(youtubeEmbedUrl).pathname.split('/').filter(Boolean).at(-1)
        if (!videoId) {
          throw new Error('Unable to identify the embedded YouTube video.')
        }

        player = new youtubeApi.Player(youtubePlayerContainerRef.current, {
          height: '100%',
          width: '100%',
          videoId,
          playerVars: {
            autoplay: 1,
            controls: 1,
            enablejsapi: 1,
            mute: 0,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
            ...(youtubeStartSeconds > 0 && { start: youtubeStartSeconds }),
          },
          events: {
            onReady: () => {
              if (!active) {
                player.destroy()
                return
              }

              youtubeApiPlayerRef.current = player
              setYoutubePlayerReady(true)
              if (youtubeStartSeconds > 0) {
                player.seekTo(youtubeStartSeconds, true)
                onVideoTimeUpdate(youtubeStartSeconds)
              } else {
                const initialTime = player.getCurrentTime()
                if (Number.isFinite(initialTime)) {
                  onVideoTimeUpdate(initialTime)
                }
              }
              intervalId = window.setInterval(() => {
                const currentTime = player.getCurrentTime()
                if (Number.isFinite(currentTime)) {
                  onVideoTimeUpdate(currentTime)
                }
              }, 250)
            },
            onError: (event) => {
              setVideoStageError(`YouTube could not play this video (error ${event.data}).`)
            },
          },
        })
      })
      .catch((error) => {
        if (active) {
          setVideoStageError(error instanceof Error ? error.message : 'Unable to sync stages with video playback.')
        }
      })

    return () => {
      active = false
      window.clearInterval(intervalId)
      youtubeApiPlayerRef.current = null
      player?.destroy()
    }
  }, [experienceMode, onVideoTimeUpdate, youtubeEmbedUrl, youtubeStartSeconds])

  function toggleLivestream() {
    const shouldShow = !livestreamVisible

    if (youtubeApiPlayerRef.current) {
      if (shouldShow) {
        youtubeApiPlayerRef.current.unMute()
      } else {
        youtubeApiPlayerRef.current.mute()
      }
    }

    if (videoPlayerRef.current) {
      videoPlayerRef.current.muted = !shouldShow
    }

    setLivestreamVisible(shouldShow)
  }

  function jumpToStage(targetStage, targetPageId) {
    const seconds = getTimestampForStage(targetStage)
    if (seconds === undefined || !youtubeApiPlayerRef.current) return

    youtubeApiPlayerRef.current.seekTo(seconds, true)
    youtubeApiPlayerRef.current.playVideo()
    setActivePageId(targetPageId)
  }

  function getSongForStage(songStage) {
    return presentationSongs.find((song) => song.stage === songStage)
  }

  function renderSongJumpLink(song, pageId) {
    if (!song) return null

    return (
      <button
        className="song-jump-link"
        disabled={!youtubePlayerReady}
        onClick={() => jumpToStage(song.stage, pageId)}
        type="button"
      >
        <span>{toTitleCase(song.title)}{song.artist && ` - ${toTitleCase(song.artist)}`}</span>
        {song.from && <span>From <em>{toTitleCase(song.from)}</em></span>}
        {song.arrangement && <em>{toTitleCase(song.arrangement)}</em>}
      </button>
    )
  }

  return (
    <main
      className={[
        'livestream-view',
        themeStage >= rainbowTransitionStage && 'is-rainbow-transition',
        themeStage >= 11 && latestRevealedSet?.number === 'V' && 'is-final-set-revealed',
      ].filter(Boolean).join(' ')}
    >
      <div className="livestream-content">
        <div className="livestream-video-area" id="livestream-video-area">
          <div
            className="livestream-player"
            id="livestream-player"
            aria-hidden={!livestreamVisible}
            inert={!livestreamVisible}
            style={{ maxHeight: livestreamVisible ? 'min(56.25vw, 31.5rem)' : '0px' }}
          >
            <div className="livestream-video-container">
              {videoSrc ? (
                youtubeEmbedUrl ? (
                  <div className="livestream-video" ref={youtubePlayerContainerRef} />
                ) : (
                  <video
                    className="livestream-video"
                    ref={videoPlayerRef}
                    autoPlay
                    controls
                    playsInline
                    src={videoSrc}
                  >
                    Your browser does not support video playback.
                  </video>
                )
              ) : (
                <div className="livestream-video-placeholder">
                  Add a videoSrc prop to display the video.
                </div>
              )}
            </div>
          </div>
          {videoStageError && (
            <p className="video-stage-error" role="alert">{videoStageError}</p>
          )}
          <button
            className="livestream-toggle"
            type="button"
            aria-controls="livestream-player"
            aria-expanded={livestreamVisible}
            aria-label={livestreamVisible ? 'Hide livestream' : 'Show livestream'}
            onClick={toggleLivestream}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={livestreamVisible ? 'm6 14 6-6 6 6' : 'm6 10 6 6 6-6'} />
            </svg>
          </button>
        </div>

        <nav className="set-navigation" aria-label="Recital pages">
          {pages.length > 1 && (
            <button
              className="set-navigation-button"
              type="button"
              aria-label="Previous page"
              disabled={activePageIndex === 0}
              onClick={() => setActivePageId(pages[activePageIndex - 1].id)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
          )}
          {pages.length > 1 && (
            <div className="set-navigation-sets" aria-hidden="true">
              {pages.map((page, index) => (
                <span
                  className={`set-navigation-set${index === activePageIndex ? ' is-active' : ''}`}
                  key={page.id}
                />
              ))}
            </div>
          )}
          <span className="visually-hidden" aria-live="polite">
            {activePage?.type === 'welcome'
              ? 'Welcome'
              : activePage?.type === 'thank-you'
                ? activePage.heading
                : activeSet && `Set ${activeSet.number}: ${activeSet.title}`}
          </span>
          {pages.length > 1 && (
            <button
              className="set-navigation-button"
              type="button"
              aria-label="Next page"
              disabled={activePageIndex === pages.length - 1}
              onClick={() => setActivePageId(pages[activePageIndex + 1].id)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          )}
        </nav>

        {activePage?.type === 'welcome' && (
          <section className="livestream-welcome" aria-label="Welcome">
            <p>{activePage.text}</p>
            {experienceMode === 'jump' && (
              <nav className="jump-navigation" aria-label="Jump to a set or song">
                {presentationSets.map((set) => (
                  <section className="jump-navigation-set" key={set.number}>
                    <button
                      className="jump-navigation-set-button"
                      disabled={!youtubePlayerReady}
                      onClick={() => jumpToStage(set.stage, set.number)}
                      type="button"
                    >
                      {setJumpTitles[set.number]}
                    </button>
                    <ul>
                      {presentationSongs
                        .filter((song) => song.setNumber === set.number)
                        .map((song) => (
                          <li key={song.stage}>
                            <button
                              className="jump-navigation-song-button"
                              disabled={!youtubePlayerReady}
                              onClick={() => jumpToStage(song.stage, song.setNumber)}
                              type="button"
                            >
                              <span>{song.title}{song.artist && ` - ${song.artist}`}</span>
                              {song.from && <span>FROM <em>{song.from}</em></span>}
                              {song.arrangement && <em>{song.arrangement}</em>}
                            </button>
                          </li>
                        ))}
                    </ul>
                  </section>
                ))}
              </nav>
            )}
          </section>
        )}

        {activePage?.type === 'thank-you' && (
          <section className="livestream-thank-you" aria-label={activePage.heading}>
            <h1>{activePage.heading}</h1>
            <p className="thank-you-intro">{activePage.introduction}</p>
            <h2 className="thank-you-title">{activePage.specialThanksHeading}</h2>
            <div className="thank-you-guide">
              <h3>{activePage.guide.heading}</h3>
              <p>{activePage.guide.names.join(', ')}</p>
            </div>
            <div className="thank-you-groups">
              {activePage.groups.map((group) => (
                <section className="thank-you-group" key={group.heading}>
                  <h3>{group.heading}</h3>
                  {group.entries.map((entry, entryIndex) => (
                    <p key={entryIndex}>
                      {entry.lines.map((line, lineIndex) => (
                        <span key={lineIndex}>
                          {lineIndex > 0 && <br />}
                          {line}
                        </span>
                      ))}
                      {entry.role && <> <em>{entry.role}</em></>}
                    </p>
                  ))}
                </section>
              ))}
            </div>
            <div className="thank-you-additional">
              {activePage.additionalThanks.map((person) => (
                <p key={person}>{person}</p>
              ))}
            </div>
            <p className="thank-you-message">{activePage.closingMessage}</p>
          </section>
        )}

        {activeSet && (
          <article className="livestream-notes">
            <h1>
              <button
                className="set-title-jump-link"
                disabled={!youtubePlayerReady}
                onClick={() => {
                  const set = presentationSets.find((item) => item.number === activeSet.number)
                  if (set) jumpToStage(set.stage, activeSet.number)
                }}
                type="button"
              >
                {activeSet.number}. {activeSet.title}
              </button>
            </h1>
            {activeSet.sections.map((section, sectionIndex) => (
              <section className="set-section" key={sectionIndex}>
                {section.paragraphs.map((paragraph, paragraphIndex) => (
                  <div
                    className="setlist-entry"
                    key={`${sectionIndex}-${paragraphIndex}`}
                  >
                    {renderSongJumpLink(getSongForStage(paragraph.releaseStage), activeSet.number)}
                    <p>{paragraph.text.split(/(Curtains|Merrily We Roll Along)/g).map((part, index) => (
                      part === 'Curtains' || part === 'Merrily We Roll Along'
                        ? <em key={index}>{part}</em>
                        : part
                    ))}</p>
                    {paragraph.bilingualLyrics && (
                      <div className="bilingual-lyrics">
                        {paragraph.bilingualLyrics.map((stanza, stanzaIndex) => (
                          <div className="lyric-stanza" key={stanzaIndex}>
                            {stanza.map((line, lineIndex) => (
                              <div className="lyric-line" key={lineIndex}>
                                <span>{line.french || '\u00a0'}</span>
                                <span>{line.lyric}</span>
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </section>
            ))}
          </article>
        )}
      </div>
    </main>
  )
}
