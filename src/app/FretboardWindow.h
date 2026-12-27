#pragma once

#include <juce_gui_basics/juce_gui_basics.h>

namespace ft
{

/** Eigenes Fenster mit dem Griffbrett: Name und Oktave jedes Tons, der gerade klingende Ton ist hervorgehoben.
    Bleibt vor dem Hauptfenster, damit man beide zusammen benutzen kann. */
class FretboardWindow : public juce::DocumentWindow
{
public:
    FretboardWindow();
    ~FretboardWindow() override;

    /** Inhalt aus der Oberflaeche: { title, open, fretted, strings: [{ label, midi, notes: [..] }] } (tiefste Saite zuerst). */
    void setData (const juce::var& data);

    /** Gerade klingender Ton (MIDI), -1 = keiner. */
    void setSounding (int midi);

    void closeButtonPressed() override { setVisible (false); }

private:
    class Board;
    Board* board = nullptr; // gehoert dem Fenster (setContentOwned)

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (FretboardWindow)
};

} // namespace ft
