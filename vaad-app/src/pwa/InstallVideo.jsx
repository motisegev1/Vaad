import React from 'react';

/*
 * The "add the app to the home screen" video (iPhone and Android, 48 seconds).
 * Only the poster loads with the page; the video itself (5 MB) is downloaded when Play is pressed.
 */
export default function InstallVideo({ className = '' }) {
  return (
    <video
      controls
      playsInline
      preload="none"
      poster="/videos/install-app.jpg"
      width="576"
      height="1024"
      aria-label="סרטון: איך מוסיפים את וועד AI למסך הבית באייפון ובאנדרואיד"
      className={`block w-full max-w-[280px] h-auto aspect-[9/16] rounded-lg border border-light-outline-variant bg-light-inverse-surface ${className}`}
    >
      <source src="/videos/install-app.mp4" type="video/mp4" />
    </video>
  );
}
