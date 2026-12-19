# FinIntel visual design

## Overview

FinIntel presents Indian-market research in a restrained, editorial layout. The dashboard, company research, agent transcripts, and conversation history share the same navigation and typography.

## Colors

Light mode uses a warm paper background (#FBFAF6), a quiet raised surface (#F1EFE7), charcoal text (#242A23), and forest green for links and primary actions (#35533E). Gains use green and losses use brick red. Always show a label, direction, or signed number with financial status colors. Dark mode uses warm charcoal surfaces and lighter greens.

Design tokens live in [globals.css](frontend/app/globals.css). The chart library and controls take their colors from the same tokens.

## Typography

Use Instrument Serif for the wordmark and editorial headings, Inter for controls and body text, and tabular JetBrains Mono for prices, ratios, and timestamps.

## Layout

Use thin rules to group related information and maintain one clear primary action per section. Keep market lists in tables. Let wide tables scroll within their containers on smaller screens. Use a narrow conversation index in Chat.

## Components

Use low-radius controls and restrained surface changes. Keep icons on actions where they help recognition. Use labels for navigation and research-run status. Distinguish an empty result from a failed request and give recoverable errors a retry.
