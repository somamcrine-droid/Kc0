'use client'

import { useEffect } from 'react'
import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
import { Keyboard, KeyboardResize } from '@capacitor/keyboard'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'

export function CapacitorAppBootstrap() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return

    const root = document.documentElement
    root.classList.add('capacitor-native')
    let active = true
    const listeners: PluginListenerHandle[] = []

    void StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined)
    void StatusBar.setOverlaysWebView({ overlay: false }).catch(() => undefined)
    void Keyboard.setResizeMode({ mode: KeyboardResize.Native }).catch(() => undefined)
    void Keyboard.setAccessoryBarVisible({ isVisible: false }).catch(() => undefined)
    void SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => undefined)

    const showListener = Keyboard.addListener('keyboardWillShow', () => root.classList.add('capacitor-keyboard-open'))
    const hideListener = Keyboard.addListener('keyboardWillHide', () => root.classList.remove('capacitor-keyboard-open'))
    void Promise.all([showListener, hideListener]).then((registeredListeners) => {
      if (active) listeners.push(...registeredListeners)
      else registeredListeners.forEach((listener) => void listener.remove())
    }).catch(() => undefined)

    return () => {
      active = false
      root.classList.remove('capacitor-native', 'capacitor-keyboard-open')
      listeners.forEach((listener) => void listener.remove())
    }
  }, [])

  return null
}
