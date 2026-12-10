import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { App } from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation}>
        <Tooltip.Provider delayDuration={300} skipDelayDuration={150}>
          <App />
        </Tooltip.Provider>
      </LazyMotion>
    </MotionConfig>
  </StrictMode>,
);
