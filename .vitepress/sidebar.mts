// Generated from the docs.slicervm.com MkDocs nav, minus dropped pages.
import type { DefaultTheme } from 'vitepress'

export const sidebar: DefaultTheme.SidebarItem[] = [
  {
    "text": "Getting started",
    "items": [
      {
        "text": "Introduction",
        "link": "/docs/"
      },
      {
        "text": "Installation",
        "link": "/docs/getting-started/install"
      },
      {
        "text": "Walkthrough",
        "link": "/docs/getting-started/walkthrough"
      },
      {
        "text": "Give your agent its own computer",
        "link": "/docs/getting-started/agent-computer"
      },
      {
        "text": "Sandbox your agent in a microVM",
        "link": "/docs/getting-started/agent-sandbox"
      },
      {
        "text": "Automated workspaces",
        "link": "/docs/getting-started/workspaces"
      },
      {
        "text": "Running in the background",
        "link": "/docs/getting-started/daemon"
      }
    ],
    "collapsed": false
  },
  {
    "text": "Tasks",
    "items": [
      {
        "text": "Customise with userdata",
        "link": "/docs/tasks/userdata"
      },
      {
        "text": "Copy files to/from a VM",
        "link": "/docs/tasks/copy-files"
      },
      {
        "text": "Worktrees",
        "link": "/docs/tasks/worktrees"
      },
      {
        "text": "Execute commands in a VM",
        "link": "/docs/tasks/execute-commands"
      },
      {
        "text": "Expose ports from a VM",
        "link": "/docs/tasks/expose-ports"
      },
      {
        "text": "Intercept VM egress",
        "link": "/docs/tasks/intercept-egress"
      },
      {
        "text": "Build a custom root filesystem",
        "link": "/docs/tasks/custom-image"
      },
      {
        "text": "Logs & Monitoring",
        "link": "/docs/tasks/monitoring"
      },
      {
        "text": "Share files over NFS",
        "link": "/docs/tasks/share-files-with-nfs"
      }
    ],
    "collapsed": false
  },
  {
    "text": "Storage",
    "items": [
      {
        "text": "Overview",
        "link": "/docs/storage/overview"
      },
      {
        "text": "Devmapper",
        "link": "/docs/storage/devmapper"
      }
    ],
    "collapsed": false
  },
  {
    "text": "Reference",
    "items": [
      {
        "text": "REST API",
        "link": "/docs/reference/api"
      },
      {
        "text": "YAML Config",
        "link": "/docs/reference/config"
      },
      {
        "text": "Images for microVMs",
        "link": "/docs/reference/images"
      },
      {
        "text": "SSH access to VMs",
        "link": "/docs/reference/ssh"
      },
      {
        "text": "Secret management",
        "link": "/docs/reference/secrets"
      },
      {
        "text": "Custom Certificate Authority",
        "link": "/docs/reference/ca-trust"
      },
      {
        "text": "Networking",
        "link": "/docs/reference/networking"
      },
      {
        "text": "Troubleshooting",
        "link": "/docs/reference/troubleshooting"
      }
    ],
    "collapsed": false
  },
  {
    "text": "Proxy",
    "items": [
      {
        "text": "Overview",
        "link": "/docs/proxy/overview"
      },
      {
        "text": "Setup for Linux",
        "link": "/docs/proxy/linux"
      },
      {
        "text": "Secret Injection",
        "link": "/docs/proxy/secret-injection"
      },
      {
        "text": "Transparent Proxy Helper",
        "link": "/docs/proxy/transparent"
      }
    ],
    "collapsed": false
  },
  {
    "text": "Platform",
    "items": [
      {
        "text": "Overview",
        "link": "/docs/platform/overview"
      },
      {
        "text": "Quickstart",
        "link": "/docs/platform/quickstart"
      },
      {
        "text": "VM Lifecycle",
        "link": "/docs/platform/lifecycle"
      },
      {
        "text": "Build once, fork many",
        "link": "/docs/platform/forking"
      },
      {
        "text": "Go SDK",
        "link": "/docs/platform/go-sdk"
      },
      {
        "text": "TypeScript SDK",
        "link": "/docs/platform/typescript-sdk"
      },
      {
        "text": "Run a task in DicerVM",
        "link": "/docs/platform/ephemeral-tasks"
      },
      {
        "text": "DicerVM per host",
        "link": "/docs/platform/single-instance"
      },
      {
        "text": "DicerVM per tenant",
        "link": "/docs/platform/instance-per-tenant"
      },
      {
        "text": "Examples",
        "items": [
          {
            "text": "Video conversion (Go)",
            "link": "/docs/platform/video-conversion"
          },
          {
            "text": "Video conversion (TypeScript)",
            "link": "/docs/platform/typescript-video-conversion"
          }
        ]
      },
      {
        "text": "OpenAPI Spec",
        "link": "/docs/platform/openapi"
      },
      {
        "text": "Build a custom image",
        "link": "/docs/platform/custom-images"
      },
      {
        "text": "Publish your own images",
        "link": "/docs/platform/publish-images"
      }
    ],
    "collapsed": false
  },
  {
    "text": "Examples",
    "items": [
      {
        "text": "Overview",
        "link": "/docs/examples/"
      },
      {
        "text": "AI and agents",
        "items": [
          {
            "text": "Sandboxing Coding Agents",
            "link": "/docs/examples/coding-agents"
          }
        ]
      },
      {
        "text": "Containers and CI",
        "items": [
          {
            "text": "Run containers with Docker",
            "link": "/docs/examples/docker"
          },
          {
            "text": "Remote Docker builds over SSH",
            "link": "/docs/examples/buildkit"
          },
          {
            "text": "Run Jenkins for CI/CD",
            "link": "/docs/examples/jenkins"
          },
          {
            "text": "Remote VSCode",
            "link": "/docs/examples/remote-vscode"
          }
        ]
      },
      {
        "text": "Home lab and networking",
        "items": [
          {
            "text": "PiHole Adblocker",
            "link": "/docs/examples/pihole-adblock"
          }
        ]
      },
      {
        "text": "Kubernetes",
        "items": [
          {
            "text": "HA Kubernetes",
            "link": "/docs/examples/ha-k3s"
          },
          {
            "text": "Multiple machine Kubernetes",
            "link": "/docs/examples/multiple-machine-k3s"
          }
        ]
      },
      {
        "text": "OpenFaaS",
        "items": [
          {
            "text": "OpenFaaS on K3s",
            "link": "/docs/examples/openfaas"
          },
          {
            "text": "OpenFaaS Edge (All-In-One)",
            "link": "/docs/examples/openfaas-edge"
          }
        ]
      }
    ],
    "collapsed": false
  }
]
