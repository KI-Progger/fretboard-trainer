#include "app/FretboardWindow.h"

namespace ft
{

namespace
{
    // Farben wie in der Oberflaeche (styles.css)
    const juce::Colour background { 0xff111318 }, wood { 0xff2a2018 }, wire { 0xff8d8880 }, nut { 0xffe9e2d0 },
                       text { 0xffe8eaf0 }, dim { 0xff9aa1b0 }, chip { 0xff3a3f4b }, accent { 0xfff0b429 }, onAccent { 0xff1a1405 };
}

class FretboardWindow::Board : public juce::Component
{
public:
    struct String
    {
        juce::String label;
        int midi = 0;
        juce::StringArray notes;
    };

    void setData (const juce::var& data)
    {
        openLabel = data["open"].toString();
        fretted = data["fretted"];
        strings.clear();
        frets = 0;

        if (const auto* list = data["strings"].getArray())
            for (const auto& s : *list)
            {
                String string { s["label"].toString(), static_cast<int> (s["midi"]), {} };
                if (const auto* notes = s["notes"].getArray())
                    for (const auto& n : *notes)
                        string.notes.add (n.toString());
                frets = juce::jmax (frets, string.notes.size() - 1);
                strings.push_back (std::move (string));
            }

        repaint();
    }

    void setSounding (int midi)
    {
        if (std::exchange (sounding, midi) != midi)
            repaint();
    }

    int numStrings() const { return static_cast<int> (strings.size()); }

    void paint (juce::Graphics& g) override
    {
        g.fillAll (background);
        if (strings.empty() || frets <= 0)
            return;

        auto area = getLocalBounds().toFloat().reduced (10.0f, 8.0f);
        const auto numbers = area.removeFromBottom (22.0f);
        const auto rowH = area.getHeight() / static_cast<float> (strings.size());
        const auto labelW = 38.0f;
        const auto cellW = (area.getWidth() - labelW) / static_cast<float> (frets + 1); // Leersaite + Buende
        const auto nutX = area.getX() + labelW + cellW;
        const auto centreX = [&] (int fret) { return area.getX() + labelW + (static_cast<float> (fret) + 0.5f) * cellW; };
        const auto centreY = [&] (int string) // hoechste Saite oben, wie auf einer Tabulatur
        { return area.getBottom() - (static_cast<float> (string) + 0.5f) * rowH; };

        g.setColour (wood);
        g.fillRect (area.withLeft (nutX));

        if (fretted)
        {
            const auto r = juce::jmin (rowH, cellW) * 0.12f;
            const auto dot = [&] (int fret, float y)
            { g.fillEllipse (centreX (fret) - r, y - r, 2.0f * r, 2.0f * r); };
            g.setColour (dim.withAlpha (0.6f));
            for (int f = 1; f <= frets; ++f)
            {
                const auto position = f % 12;
                if (position == 0)
                {
                    dot (f, area.getY() + rowH);
                    dot (f, area.getBottom() - rowH);
                }
                else if (position == 3 || position == 5 || position == 7 || position == 9)
                    dot (f, area.getCentreY() + (strings.size() % 2 == 1 ? 0.5f * rowH : 0.0f));
            }
        }

        for (int f = 1; f <= frets; ++f)
        {
            g.setColour (wire.withAlpha (fretted ? 0.9f : 0.3f));
            g.fillRect (nutX + static_cast<float> (f) * cellW - 1.0f, area.getY(), 2.0f, area.getHeight());
        }
        g.setColour (nut);
        g.fillRect (nutX - 3.0f, area.getY(), 5.0f, area.getHeight());

        const auto chipH = juce::jmin (26.0f, rowH * 0.78f);
        const auto chipW = juce::jmin (46.0f, cellW - 6.0f);
        const auto noteFont = juce::Font (juce::FontOptions (juce::jmin (chipH * 0.72f, chipW * 0.46f), juce::Font::bold));

        for (int s = 0; s < numStrings(); ++s)
        {
            const auto& string = strings[static_cast<size_t> (s)];
            const auto y = centreY (s);
            const auto thickness = 1.0f + 1.6f * static_cast<float> (numStrings() - 1 - s) / static_cast<float> (numStrings());

            g.setColour (wire);
            g.fillRect (area.getX() + labelW, y - 0.5f * thickness, area.getWidth() - labelW, thickness);
            g.setColour (dim);
            g.setFont (juce::FontOptions (14.0f));
            g.drawText (string.label, juce::Rectangle<float> (area.getX(), y - 10.0f, labelW - 6.0f, 20.0f), juce::Justification::centredLeft);

            g.setFont (noteFont);
            for (int f = 0; f < string.notes.size(); ++f)
            {
                const auto& name = string.notes[f];
                const bool natural = ! name.containsChar (0x266f); // Kreuz
                const bool sounds = string.midi + f == sounding;
                const auto box = juce::Rectangle<float> (chipW, chipH).withCentre ({ centreX (f), y });
                g.setColour (sounds ? accent : natural ? chip : background);
                g.fillRoundedRectangle (box, 5.0f);
                g.setColour (sounds ? onAccent : natural ? text : dim);
                g.drawText (name, box, juce::Justification::centred, false);
            }
        }

        g.setColour (dim);
        g.setFont (juce::FontOptions (12.0f));
        for (int f = 0; f <= frets; ++f)
            g.drawText (f == 0 ? openLabel : juce::String (f), numbers.withWidth (cellW).withX (centreX (f) - 0.5f * cellW),
                        juce::Justification::centredBottom, false);
    }

private:
    std::vector<String> strings;
    juce::String openLabel;
    int frets = 0;
    int sounding = -1;
    bool fretted = true;
};

FretboardWindow::FretboardWindow()
    : DocumentWindow ("Griffbrett", background, DocumentWindow::closeButton | DocumentWindow::minimiseButton)
{
    setUsingNativeTitleBar (true);
    board = new Board();
    setContentOwned (board, false);
    setResizable (true, false);
    setResizeLimits (520, 150, 4000, 1200);
    setAlwaysOnTop (true);
}

FretboardWindow::~FretboardWindow() = default;

void FretboardWindow::setData (const juce::var& data)
{
    const bool first = board->numStrings() == 0;
    setName (data["title"].toString());
    board->setData (data);

    // Beim ersten Oeffnen unten auf dem Bildschirm, danach dort, wo der Nutzer es hingeschoben hat
    if (first)
    {
        const auto* display = juce::Desktop::getInstance().getDisplays().getPrimaryDisplay();
        const auto screen = display != nullptr ? display->userBounds.getSmallestIntegerContainer() : juce::Rectangle<int> (0, 0, 1200, 800);
        const auto width = juce::jmin (1240, screen.getWidth() - 40);
        const auto height = 60 + 36 * board->numStrings();
        setBounds (screen.getCentreX() - width / 2, screen.getBottom() - height - 20, width, height);
    }
}

void FretboardWindow::setSounding (int midi) { board->setSounding (midi); }

} // namespace ft
