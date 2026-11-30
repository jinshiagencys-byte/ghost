export default {
  ...{
  "id": "ghost",
  "displayName": "GHOST",
  "aliases": [],
  "routing": {
    "domainSummary": "GHOST workspace for chat threads and agent-assisted work",
    "canonicalIntents": [
      "open home",
      "start a chat",
      "open a chat thread"
    ],
    "entityNouns": [
      "chat thread"
    ],
    "negativeDisambiguators": []
  },
  "screens": {
    "defaultLandingScreen": "home",
    "definitions": {
      "home": {
        "show": {
          "route": "/home"
        }
      },
      "files": {
        "show": {
          "route": "/files"
        }
      },
      "tables": {
        "show": {
          "route": "/tables"
        }
      },
      "knowledge": {
        "show": {
          "route": "/knowledge"
        }
      },
      "invoices": {
        "show": {
          "route": "/invoices"
        }
      },
      "quotes": {
        "show": {
          "route": "/quotes"
        }
      },
      "suppliers": {
        "show": {
          "route": "/suppliers"
        }
      },
      "whatsapp": {
        "show": {
          "route": "/whatsapp"
        }
      },
      "email": {
        "show": {
          "route": "/email"
        }
      },
      "excel": {
        "show": {
          "route": "/excel"
        }
      },
      "chat": {
        "show": {
          "route": "/chat"
        }
      },
      "thread": {
        "show": {
          "route": "/chat/:threadId",
          "params": {
            "type": "object",
            "properties": {
              "threadId": {
                "type": "string",
                "minLength": 1
              }
            },
            "required": [
              "threadId"
            ]
          }
        }
      },
      "database": {
        "show": {
          "route": "/database"
        }
      },
      "extensions": {
        "show": {
          "route": "/extensions"
        }
      },
      "observability": {
        "show": {
          "route": "/observability"
        }
      },
      "agent": {
        "show": {
          "route": "/settings/agent"
        }
      },
      "settings": {
        "show": {
          "route": "/settings"
        }
      },
      "whatsapp-web": {
        "show": {
          "route": "/settings/whatsapp-web"
        }
      }
    }
  },
  "entities": {
    "thread": {
      "show": "thread"
    }
  },
  "suggestableCapabilities": [],
  "guide": "Open saved threads by ID. Leave the current view in place for background work."
},
  viewPolicy: { background: "keep", query: "reveal", create: "reveal", navigate: "open" } as const,
};
