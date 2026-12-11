// A lesson's YouTube video. Until the learner presses play it is only a thumbnail, so opening a lesson does not load
// YouTube's player or cookies; after the click it plays from youtube-nocookie.com in a 16:9 frame.
import { useState } from 'react';
import { parseYouTube, youTubeEmbed, youTubeLink, youTubeThumb } from '../../shared/youtube';

export function YouTubePlayer({ url, title }: { url: string; title: string }) {
  const v = parseYouTube(url);
  const [on, setOn] = useState(false);
  const [thumbOk, setThumbOk] = useState(true);
  if (!v) return null;
  return (
    <figure className="yt">
      <div className="yt-frame">
        {on ? (
          <iframe src={youTubeEmbed(v)} title={`Video: ${title}`} loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen />
        ) : (
          <button type="button" className="yt-poster" onClick={() => setOn(true)} aria-label={`Play the video: ${title}`}>
            {thumbOk && <img src={youTubeThumb(v)} alt="" loading="lazy" onError={() => setThumbOk(false)} />}
            <span className="yt-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="28" height="28"><path d="M8 5v14l11-7z" fill="currentColor" /></svg></span>
          </button>
        )}
      </div>
      <figcaption className="muted small">
        {on ? 'Playing from YouTube.' : 'Video. Press play to load it from YouTube.'}{' '}
        <a href={youTubeLink(v)} target="_blank" rel="noreferrer">Open on YouTube</a>
      </figcaption>
    </figure>
  );
}
