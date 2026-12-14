export const profiles = {
  LocalSend: [
    "Open LocalSend on both devices and connect them to the same network. Choose a file on one device and accept it on the other.",
    "localsend.org/img/hero-desktop.webp",
    "Desktop sharing window",
  ],
  ShareX: [
    "Pick a capture area and check the after-capture actions. Leave automatic uploads off if you want screenshots to stay on your PC.",
    "getsharex.com/img/ShareX_Screenshot.png",
    "Main capture window",
  ],
  "OBS Studio": [
    "Start with a scene and add a window as a source. Make a short recording to check your picture and microphone before going live.",
    "obsproject.com/assets/images/features-new/hero_32_1_1.png",
    "Recording workspace",
  ],
  Audacity: [
    "Import a track, select a section and trim it. Export a copy to share and keep your editable project for later.",
    "manual.audacityteam.org/m/images/7/7e/selecting_audio_01.png",
    "Audio editing tools",
  ],
  "Notepad++": [
    "Open several text files in tabs. Use Find in Files to search across a folder or Go To to jump to a specific line.",
    "npp-user-manual.org/docs/images/goto.png",
    "Go To dialog",
  ],
  PowerToys: [
    "Turn on the tools you need in PowerToys Settings. Try FancyZones to snap windows into a custom desktop layout.",
    "learn.microsoft.com/en-us/windows/powertoys/images/color-picker/color-picker.png",
    "Colour picker",
  ],
  Flameshot: [
    "Select an area of the screen, add arrows or numbered steps and copy the result into a message.",
    "flameshot.org/img/in-app-screenshot-editing.jpg",
    "Screenshot annotation tools",
  ],
  "Windows Terminal": [
    "Use the menu next to the new tab button to open another shell. Choose your preferred starting profile in Settings.",
    "learn.microsoft.com/en-us/windows/terminal/images/settings-default-profile.png",
    "Default profile settings",
  ],
  "Flow Launcher": [
    "Bring up the search bar with a keyboard shortcut. Type part of an app or file name to find it without opening folders.",
    "www.flowlauncher.com/_astro/dark_screenshot.CcJ1EsJH_29bLM2.png",
    "Search results",
  ],
  ScreenToGif: [
    "Drag the recorder around a small area of your screen. Cut unwanted frames in the editor before saving a looping GIF.",
    "nickemanarin.github.io/ScreenToGif-Website/media/Startup.png",
    "Start window",
  ],
  "File Converter": [
    "Right-click a supported file in File Explorer and pick a conversion preset. The converter lives in the context menu.",
    "file-converter.io/images/screenshot3.png",
    "File conversion",
  ],
  KeePassXC: [
    "Create a local database to organise your logins. You can also open an existing KeePass database.",
    "keepassxc.org/assets/img/screenshots/welcome_screen.png",
    "Welcome screen",
  ],
};

export function compatibility(plan) {
  if (!plan.files.length)
    return "No clear Windows download found. Check the project’s instructions.";
  if (!["arm64", "x64"].includes(plan.arch))
    return "Processor unknown. Check the download requirements.";
  const name = plan.arch === "arm64" ? "Windows ARM64" : "Windows x64";
  if (!plan.files.some((file) => file.cpu === plan.arch))
    return "Processor not listed. Check support for " + name + ".";
  return "A download is labelled for " + name + ".";
}
