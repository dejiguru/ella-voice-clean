
      tailwind.config = {
        darkMode: "class",
        theme: {
          extend: {
            "colors": {
                "surface-variant": "#1E293B",
                "outline-variant": "#334155",
                "background": "#0A0D14",
                "surface-container-highest": "#1E293B",
                "surface-container-low": "#0F172A",
                "error": "#ef4444",
                "surface-dim": "#020617",
                "primary": "#1A8CFF",
                "tertiary": "#A855F7",
                "on-surface-variant": "#94A3B8",
                "surface": "#0A0D14",
                "secondary": "#3B82F6",
                "surface-container-high": "#1E293B",
                "surface-bright": "#1E293B",
                "surface-container": "#0F172A",
                "on-surface": "#E2E8F0",
                "outline": "#64748B",
                "inverse-surface": "#F1F5F9",
                "inverse-on-surface": "#0F172A"
            },
            "borderRadius": {
                "DEFAULT": "0.25rem",
                "lg": "0.5rem",
                "xl": "0.75rem",
                "full": "9999px"
            },
            "spacing": {
                "margin-mobile": "20px",
                "unit": "8px",
                "container-max": "1440px",
                "margin-desktop": "40px",
                "gutter": "20px",
                "bento-gap": "20px"
            },
            "fontFamily": {
                "headline-md": ["Inter"],
                "label-md": ["Inter"],
                "headline-lg": ["Inter"],
                "display-lg": ["Inter"],
                "label-sm": ["Inter"],
                "headline-lg-mobile": ["Inter"],
                "body-lg": ["Inter"],
                "body-md": ["Inter"]
            },
            "fontSize": {
                "headline-md": ["24px", {"lineHeight": "32px", "fontWeight": "600"}],
                "label-md": ["14px", {"lineHeight": "20px", "letterSpacing": "0.01em", "fontWeight": "500"}],
                "headline-lg": ["32px", {"lineHeight": "40px", "letterSpacing": "-0.01em", "fontWeight": "600"}],
                "display-lg": ["48px", {"lineHeight": "56px", "letterSpacing": "-0.02em", "fontWeight": "700"}],
                "label-sm": ["12px", {"lineHeight": "16px", "letterSpacing": "0.05em", "fontWeight": "600"}],
                "headline-lg-mobile": ["24px", {"lineHeight": "32px", "fontWeight": "600"}],
                "body-lg": ["18px", {"lineHeight": "28px", "fontWeight": "400"}],
                "body-md": ["16px", {"lineHeight": "24px", "fontWeight": "400"}]
            }
          },
        },
      }
    