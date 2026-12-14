import React, { useRef, useState, useEffect } from "react";
import { projectIcon } from "./projectIcons.js";
import icons from "./discover-icons/index.js";
import { featured } from "./githubSearch.js";
export default function AppIcon({ app, online = true }) {
  const local = featured(app.slug);
  const [src, set] = useState(null);
  const target = useRef(null);
  const deep = !!app.plan?.files.length;
  useEffect(() => {
    if (!online || local || src || !target.current || app.stars === undefined)
      return;
    let active = true;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      projectIcon(app.slug, deep).then((url) => {
        if (active && url) set(url);
      });
    });
    observer.observe(target.current);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [app.slug, app.stars, local, src, deep, online]);
  return local || src ? (
    <img
      src={local ? icons[local.name] : src}
      alt=""
      className="discoverIcon"
    />
  ) : (
    <span ref={target} aria-hidden="true" className="discoverIcon repoLetter">
      {app.name[0].toUpperCase()}
    </span>
  );
}
