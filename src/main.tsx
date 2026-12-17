import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { App } from './App';
import { ErrorBoundary } from './ErrorBoundary';
import './styles.css';
import './styles/learner-core.css';
import './styles/learning.css';
import './styles/verify.css';
import './styles/admin.css';
import './styles/admin-members.css';
import './styles/admin-insights.css';
import './styles/dark-theme.css';
import './styles/card-hover.css';
import './revamp.css'; // last: page motion and wide-screen width

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation}>
        <Tooltip.Provider delayDuration={300} skipDelayDuration={150}>
          <ErrorBoundary><App /></ErrorBoundary>
        </Tooltip.Provider>
      </LazyMotion>
    </MotionConfig>
  </StrictMode>,
);
