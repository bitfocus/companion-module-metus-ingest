# Metus Ingest

Controls [Metus Ingest](https://www.metus.com/metus-ingest/) through [IngestWeb](https://metuskb.atlassian.net/wiki/spaces/INGEST/pages/3182559237/Metus+IngestWEB+Controller).

## Requirements

- Metus INGEST 5.9.4.2 or later
- Metus Ingest Control Agent 3.3.5 or later
- Metus INGEST WEB 2.2.0 or later

## Setup

1. Log in to IngestWeb as an administrator and open the Users page.
2. Create a user with the **Operator** role.
3. In Companion, enter the address of the IngestWeb API, such as `http://192.168.0.115:5000`. The default port is 5000.
4. Enter the name and password of the new user.

## Coming from version 1

Version 1 used the telnet connection of a single Ingest. This version uses IngestWeb, so the connection needs the steps above before it works again. The address is filled in for you on the assumption that IngestWeb runs on the same computer as Ingest. Change it if that isn't the case.

Existing buttons are converted. They look for the Ingest by its old address and for encoders named "Encoder 1", "Encoder 2" and so on, as before. If IngestWeb lists the Ingest under another address and controls more than one, choose the encoder or Ingest again in the button.

## Actions

- **Start, Stop, Pause and Split Encoder**, and **Start/Stop Encoder**
- **Start, Stop, Pause and Split All Encoders** of one Ingest
- **Start, Stop, Pause and Split All Ingests**, also as **Sync**
- **Load Project** on one Ingest

## Feedbacks

- Encoder running, paused or stopped, or all three with their own colors
- Encoder preview, start/stop button text and profile buffer values
- CPU, RAM and disk usage, and CPU and RAM graphs
- Alarm count, buffer value and dropped count at or above a limit

## Variables

Each Ingest has its name, address, status, CPU, RAM and disk usage, alarm count and encoder counts. Each encoder and profile has its name, status, duration, timecode, buffer and dropped count.

Encoders are found by name. After renaming one in Ingest, choose it again in your buttons.
