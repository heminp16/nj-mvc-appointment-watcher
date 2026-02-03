# NJ MVC Appointment Watcher

NJ MVC Appointment Watcher is a Tampermonkey userscript that monitors New Jersey MVC appointment availability, highlights preferred locations, and alerts you when earlier appointment slots become available.

It is especially useful for Real ID appointments, where availability changes frequently.

----------

## Features

-   Automatically refreshes the NJ MVC appointment page
    
-   Highlights user-selected MVC locations
    
-   Displays a pinned summary of nearby locations with appointments
    
-   Alerts when earlier appointment dates appear
    
-   Allows editing and saving a personal profile
    
-   Pauses auto-refresh while editing personal profile to prevent data loss
    
-   Saves preferences between browser sessions
    

----------

## Requirements

-   A modern web browser (Chrome, Edge, or Firefox)
    
-   Tampermonkey browser extension
    

----------

## Installation

### Step 1: Install Tampermonkey

Install the Tampermonkey extension for your browser:

-   Chrome / Edge: [https://www.tampermonkey.net/](https://www.tampermonkey.net/)
    
-   Firefox: [https://www.tampermonkey.net/](https://www.tampermonkey.net/)
    

----------

### Step 2: Install the userscript

Install the script using **one of the following methods**:

**Option A (recommended):**

-   Click the file **`nj-mvc-appointment-watcher.user.js`** in this repository
    
-   GitHub will prompt you to open Tampermonkey
    
-   Click **Install**
    

**Option B (direct link):**

-   Click the [direct installation link](https://github.com/heminp16/nj-mvc-appointment-watcher/raw/refs/heads/main/nj-mvc-appointment-watcher.user.js) 
    
-   Tampermonkey will open an install screen
    
-   Click **Install**
    

----------

### Step 3: Open the NJ MVC appointment page

Navigate to:

```
https://telegov.njportal.com/njmvc/AppointmentWizard/

```

Once the page loads, the script will activate automatically.

----------

## How to Use

1.  Open the NJ MVC appointment page
    
2.  Use the profile panel to enter your information
    
3.  Select your preferred MVC locations from the list
    
4.  Click **Save Profile** to apply changes
    
5.  Leave the page open while the script monitors availability
    
6.  When an earlier appointment becomes available, you will receive an alert
    

The script only alerts for locations you select.

----------

## Auto-Reload Control

A toggle button appears at the top of the page:

-   Auto-Reload ON: The page refreshes automatically
    
-   Auto-Reload OFF: No automatic refresh
    

Auto-reload is automatically paused while editing your profile.

----------

## Data Storage

All data is stored locally in your browser using local storage.  
No data is transmitted or shared.

----------

## Disclaimer

This project is not affiliated with or endorsed by the New Jersey Motor Vehicle Commission.

Use at your own discretion.

----------

## License

This project is licensed under the MIT License.  
See the `LICENSE` file for details.