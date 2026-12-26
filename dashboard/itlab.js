/* IT Lab: one page for IT learning, tools, computer fixes and the sites you research with.
   - A built-in library of trusted links in eight groups (plain data below; edit freely).
   - Your own links: Research links with an IT group (state.resources, category 'it', group), so they sync.
   - Pin (☆) any link, built-in or yours, to the row at the top. Pinning a built-in saves it as one of your links.
   - Fix-it commands with Copy buttons for Windows, Linux and networking.
   Uses app.js globals: state, h, $, $$, uid, commit, toast, safeUrl, withScheme, IT_GROUPS. */

const IT_GROUP_INFO = {
  windows: { name: 'Windows', icon: 'i-g-desktop', blurb: 'Official help, docs and power tools' },
  linux: { name: 'Linux', icon: 'i-g-server', blurb: 'Docs, distros and learning the basics' },
  hardware: { name: 'PC parts & hardware', icon: 'i-g-chip', blurb: 'Builds, compatibility, reviews and specs' },
  cli: { name: 'Command line & tools', icon: 'i-g-terminal', blurb: 'Command references and must-have utilities' },
  fixes: { name: 'Computer fixes', icon: 'i-g-wrench', blurb: 'Troubleshooting help and diagnostic tools' },
  network: { name: 'Networking & security', icon: 'i-g-shield', blurb: 'How networks work and staying safe' },
  courses: { name: 'IT courses & certs', icon: 'i-g-cap', blurb: 'Udemy, certifications and free training' },
  ai: { name: 'AI learning & research', icon: 'i-g-spark', blurb: 'Courses, docs, models and papers' },
};

// [title, url, short note]: well-known, long-lived pages
const IT_LIBRARY = {
  windows: [
    ['Microsoft Support', 'https://support.microsoft.com/', 'Official help for Windows and Office'],
    ['Windows docs on Microsoft Learn', 'https://learn.microsoft.com/windows/', 'Deployment, settings and admin docs'],
    ['Windows release health', 'https://learn.microsoft.com/windows/release-health/', 'Known issues in current updates'],
    ['Sysinternals', 'https://learn.microsoft.com/sysinternals/', 'Process Explorer, Autoruns, TCPView'],
    ['PowerToys', 'https://learn.microsoft.com/windows/powertoys/', 'Free power-user utilities from Microsoft'],
    ['Download Windows 11', 'https://www.microsoft.com/software-download/windows11', 'Installer, media tool and ISO'],
    ['Windows Terminal docs', 'https://learn.microsoft.com/windows/terminal/', 'Tabs, profiles and settings for the terminal'],
    ['WSL: Linux on Windows', 'https://learn.microsoft.com/windows/wsl/', 'Run Linux inside Windows'],
    ['winget docs', 'https://learn.microsoft.com/windows/package-manager/winget/', 'Install and update apps from the command line'],
    ['Microsoft Update Catalog', 'https://www.catalog.update.microsoft.com/', 'Download individual updates and drivers'],
    ['ElevenForum', 'https://www.elevenforum.com/', 'Windows 11 tutorials and help'],
    ['NirSoft utilities', 'https://www.nirsoft.net/', 'Small free tools for Windows troubleshooting'],
  ],
  linux: [
    ['ArchWiki', 'https://wiki.archlinux.org/', 'The best Linux docs, useful on any distro'],
    ['Ubuntu documentation', 'https://help.ubuntu.com/', 'Desktop and server guides'],
    ['Linux Journey', 'https://linuxjourney.com/', 'Learn Linux step by step, free'],
    ['The Linux Command Line (book)', 'https://linuxcommand.org/tlcl.php', 'Free book by William Shotts'],
    ['Linux man pages', 'https://man7.org/linux/man-pages/', 'Reference for every command'],
    ['DistroWatch', 'https://distrowatch.com/', 'Compare Linux distributions'],
    ['Ask Ubuntu', 'https://askubuntu.com/', 'Q&A for Ubuntu problems'],
    ['Linux Mint', 'https://linuxmint.com/', 'Friendly distro for Windows switchers'],
    ['Debian documentation', 'https://www.debian.org/doc/', 'Manuals and guides for Debian'],
    ['Fedora docs', 'https://docs.fedoraproject.org/', 'Guides for Fedora'],
    ['OverTheWire: Bandit', 'https://overthewire.org/wargames/bandit/', 'Learn the shell by playing a game'],
    ['Linux Foundation training', 'https://training.linuxfoundation.org/', 'Linux and cloud courses and certs'],
    ['Flathub', 'https://flathub.org/', 'App store for Linux desktop apps'],
  ],
  hardware: [
    ['PCPartPicker', 'https://pcpartpicker.com/', 'Plan a build and check compatibility'],
    ['Tom\u2019s Hardware', 'https://www.tomshardware.com/', 'Reviews, guides and GPU/CPU rankings'],
    ['TechPowerUp GPU database', 'https://www.techpowerup.com/gpu-specs/', 'Specs for every graphics card'],
    ['Logical Increments', 'https://www.logicalincrements.com/', 'Build tiers by budget'],
    ['Gamers Nexus', 'https://gamersnexus.net/', 'In-depth hardware testing'],
    ['r/buildapc', 'https://www.reddit.com/r/buildapc/', 'Ask the build community'],
    ['PCPartPicker build guides', 'https://pcpartpicker.com/guide/', 'Example builds at every budget'],
    ['PassMark CPU benchmarks', 'https://www.cpubenchmark.net/', 'Compare processor performance'],
    ['RTINGS', 'https://www.rtings.com/', 'Monitor, TV and headphone reviews'],
    ['Notebookcheck', 'https://www.notebookcheck.net/', 'Laptop reviews and specs'],
    ['Crucial upgrade advisor', 'https://www.crucial.com/store/advisor', 'Which RAM and SSD fit your PC'],
    ['iFixit', 'https://www.ifixit.com/', 'Repair guides for PCs and devices'],
  ],
  cli: [
    ['explainshell', 'https://explainshell.com/', 'Paste a command, see what each part does'],
    ['tldr pages', 'https://tldr.sh/', 'Short, practical command examples'],
    ['SS64 command reference', 'https://ss64.com/', 'CMD, PowerShell, bash and macOS'],
    ['PowerShell docs', 'https://learn.microsoft.com/powershell/', 'Learn and look up PowerShell'],
    ['Ninite', 'https://ninite.com/', 'Install common apps in one go'],
    ['Rufus', 'https://rufus.ie/', 'Make bootable USB drives'],
    ['Ventoy', 'https://www.ventoy.net/', 'Boot many ISOs from one USB'],
    ['7-Zip', 'https://www.7-zip.org/', 'Free file archiver'],
    ['regex101', 'https://regex101.com/', 'Build and test regular expressions'],
    ['ShellCheck', 'https://www.shellcheck.net/', 'Find bugs in shell scripts'],
    ['cheat.sh', 'https://cheat.sh/', 'Quick command cheat sheets'],
    ['Bash manual', 'https://www.gnu.org/software/bash/manual/', 'The official Bash reference'],
    ['Git docs', 'https://git-scm.com/doc', 'Learn and look up Git'],
    ['Chocolatey', 'https://chocolatey.org/', 'Package manager for Windows'],
    ['Everything search', 'https://www.voidtools.com/', 'Find any file instantly on Windows'],
    ['Oh My Posh', 'https://ohmyposh.dev/', 'Nicer prompts for any shell'],
  ],
  fixes: [
    ['BleepingComputer forums', 'https://www.bleepingcomputer.com/forums/', 'Free help with problems and malware'],
    ['Super User', 'https://superuser.com/', 'Q&A for computer problems'],
    ['Tom\u2019s Hardware forums', 'https://forums.tomshardware.com/', 'Hardware and build troubleshooting'],
    ['CrystalDiskInfo', 'https://crystalmark.info/en/software/crystaldiskinfo/', 'Check drive health (S.M.A.R.T.)'],
    ['HWiNFO', 'https://www.hwinfo.com/', 'Temperatures, sensors and system details'],
    ['Memtest86+', 'https://www.memtest.org/', 'Test RAM for errors'],
    ['Malwarebytes', 'https://www.malwarebytes.com/', 'Second-opinion malware scanner'],
    ['r/techsupport', 'https://www.reddit.com/r/techsupport/', 'Ask the tech support community'],
    ['Microsoft Community', 'https://answers.microsoft.com/', 'Microsoft’s own help forums'],
    ['WinDirStat', 'https://windirstat.net/', 'See what is filling your drive'],
    ['BlueScreenView', 'https://www.nirsoft.net/utils/blue_screen_view.html', 'Read blue-screen crash dumps'],
    ['Display Driver Uninstaller', 'https://www.wagnardsoft.com/', 'Fully remove GPU drivers before reinstalling'],
    ['OCCT', 'https://www.ocbase.com/', 'Stress test CPU, GPU and power supply'],
    ['Hiren’s BootCD PE', 'https://www.hirensbootcd.org/', 'Rescue USB for PCs that won’t boot'],
  ],
  network: [
    ['Cloudflare Learning Center', 'https://www.cloudflare.com/learning/', 'DNS, TCP/IP, DDoS and more, explained'],
    ['Wireshark', 'https://www.wireshark.org/', 'See what\u2019s on your network'],
    ['Cloudflare speed test', 'https://speed.cloudflare.com/', 'Speed, latency and jitter'],
    ['Have I Been Pwned', 'https://haveibeenpwned.com/', 'Check if your email was in a breach'],
    ['CISA: Secure Our World', 'https://www.cisa.gov/secure-our-world', 'Practical security basics'],
    ['OWASP Top 10', 'https://owasp.org/www-project-top-ten/', 'The main web app security risks'],
    ['VirusTotal', 'https://www.virustotal.com/', 'Scan a file or link with many engines'],
    ['MxToolbox', 'https://mxtoolbox.com/', 'DNS, mail and blacklist checks'],
    ['DNS Checker', 'https://dnschecker.org/', 'See DNS records from around the world'],
    ['ipinfo', 'https://ipinfo.io/', 'Your public IP and where it points'],
    ['Subnet calculator', 'https://www.subnet-calculator.com/', 'Work out subnets and masks'],
    ['Nmap', 'https://nmap.org/', 'Scan your own network for devices and ports'],
    ['SSL Labs server test', 'https://www.ssllabs.com/ssltest/', 'Check a website’s HTTPS setup'],
    ['NIST vulnerability database', 'https://nvd.nist.gov/', 'Look up CVEs and their severity'],
    ['Krebs on Security', 'https://krebsonsecurity.com/', 'Security news and investigations'],
  ],
  courses: [
    ['Udemy: IT & Software', 'https://www.udemy.com/courses/it-and-software/', 'IT, networking, cloud and security courses'],
    ['Microsoft Learn training', 'https://learn.microsoft.com/training/', 'Free paths for Azure, Windows and M365'],
    ['Professor Messer', 'https://www.professormesser.com/', 'Free CompTIA A+, Network+, Security+'],
    ['CompTIA certifications', 'https://www.comptia.org/certifications', 'Exam objectives and details'],
    ['Cisco Networking Academy', 'https://www.netacad.com/', 'Networking and cybersecurity courses'],
    ['Google IT Support Certificate', 'https://grow.google/certificates/it-support/', 'Beginner IT support program'],
    ['AWS Skill Builder', 'https://skillbuilder.aws/', 'Cloud training from AWS'],
    ['freeCodeCamp', 'https://www.freecodecamp.org/', 'Free coding and Python courses'],
    ['Udemy: Network & Security', 'https://www.udemy.com/courses/it-and-software/network-and-security/', 'Networking, Security+ and ethical hacking'],
    ['Microsoft certifications', 'https://learn.microsoft.com/credentials/', 'Azure, M365 and security certs'],
    ['TryHackMe', 'https://tryhackme.com/', 'Hands-on cybersecurity labs'],
    ['Hack The Box Academy', 'https://academy.hackthebox.com/', 'Guided security training'],
    ['Coursera: Information Technology', 'https://www.coursera.org/browse/information-technology', 'University and industry IT courses'],
    ['edX', 'https://www.edx.org/', 'Free university courses'],
    ['Google Cloud Skills Boost', 'https://www.cloudskillsboost.google/', 'Google Cloud labs and paths'],
    ['ISC2', 'https://www.isc2.org/', 'Security certs incl. entry-level CC'],
    ['KodeKloud', 'https://kodekloud.com/', 'DevOps, Docker and Kubernetes labs'],
    ['LinkedIn Learning', 'https://www.linkedin.com/learning/', 'Video courses on IT and software'],
  ],
  ai: [
    ['Anthropic courses', 'https://www.anthropic.com/learn', 'Learn to build and work with Claude'],
    ['Claude docs', 'https://docs.claude.com/', 'Prompting and the Claude API'],
    ['DeepLearning.AI', 'https://www.deeplearning.ai/', 'Short courses on AI and LLMs'],
    ['Hugging Face Learn', 'https://huggingface.co/learn', 'Free courses on models, NLP and agents'],
    ['Google AI for Developers', 'https://ai.google.dev/', 'Gemini API docs and guides'],
    ['fast.ai', 'https://course.fast.ai/', 'Practical deep learning, free'],
    ['Kaggle Learn', 'https://www.kaggle.com/learn', 'Hands-on Python, ML and data micro-courses'],
    ['arXiv: AI papers', 'https://arxiv.org/list/cs.AI/recent', 'Newest AI research papers'],
    ['Udemy: Artificial Intelligence', 'https://www.udemy.com/topic/artificial-intelligence/', 'AI, ChatGPT and LLM courses'],
    ['Anthropic prompt tutorial', 'https://github.com/anthropics/prompt-eng-interactive-tutorial', 'Free interactive prompt-writing course'],
    ['Google ML Crash Course', 'https://developers.google.com/machine-learning/crash-course', 'Machine learning basics from Google'],
    ['AI for Beginners (Microsoft)', 'https://microsoft.github.io/AI-For-Beginners/', 'Free 12-week AI curriculum'],
    ['Neural Networks: Zero to Hero', 'https://karpathy.ai/zero-to-hero.html', 'Build neural nets from scratch, with video'],
    ['3Blue1Brown: neural networks', 'https://www.3blue1brown.com/topics/neural-networks', 'Visual explanations of how they work'],
    ['Hugging Face daily papers', 'https://huggingface.co/papers', 'Trending AI papers, picked daily'],
    ['Semantic Scholar', 'https://www.semanticscholar.org/', 'Search and track research papers'],
    ['Google Scholar', 'https://scholar.google.com/', 'Search academic papers and citations'],
    ['Stanford AI Index', 'https://hai.stanford.edu/ai-index', 'Yearly report on the state of AI'],
    ['Ollama', 'https://ollama.com/', 'Run open AI models on your own PC'],
    ['LMArena leaderboard', 'https://lmarena.ai/', 'Compare AI models side by side'],
  ],
};

// [command, what it does, admin?]
const IT_COMMANDS = {
  windows: { name: 'Windows', list: [
    ['DISM /Online /Cleanup-Image /RestoreHealth', 'Repair the Windows image (run this first if SFC finds problems it can\u2019t fix)', true],
    ['sfc /scannow', 'Scan and repair protected system files', true],
    ['chkdsk C: /f /r', 'Check the drive for errors (runs at the next restart)', true],
    ['winget upgrade --all', 'Update your installed apps', false],
    ['powercfg /batteryreport', 'Laptop battery health report (saved as an HTML file)', false],
    ['Get-ComputerInfo', 'Windows version, hardware and BIOS details (PowerShell)', false],
    ['shutdown /r /o /t 0', 'Restart into advanced startup options', true],
    ['systeminfo', 'Windows version, install date, last boot and installed updates', false],
    ['cleanmgr', 'Disk Cleanup: clear temp files and old update files', false],
    ['wsreset', 'Reset the Microsoft Store when it won’t open or download', false],
    ['net stop wuauserv && net start wuauserv', 'Restart the Windows Update service when updates are stuck', true],
    ['taskkill /f /im explorer.exe && start explorer', 'Restart Explorer when the taskbar or desktop freezes', false],
    ['Get-WinEvent -LogName System -MaxEvents 50 | Where-Object Level -le 2', 'Recent critical and error events (PowerShell)', false],
    ['perfmon /report', 'Full system health report (takes about a minute)', true],
    ['powercfg /energy', 'Power and battery problems report (saved as an HTML file)', true],
    ['reagentc /info', 'Check that the recovery environment is enabled', true],
    ['manage-bde -status', 'BitLocker encryption status of each drive', true],
    ['slmgr /xpr', 'Is Windows activated?', false],
    ['gpupdate /force', 'Re-apply group policy (work and school PCs)', false],
  ] },
  powershell: { name: 'PowerShell', list: [
    ['$PSVersionTable', 'Which PowerShell version you have', false],
    ['Get-Help Get-Process -Examples', 'Show examples for any command (swap in the one you want)', false],
    ['Get-Command *network*', 'Find commands by part of their name', false],
    ['Get-Process | Sort-Object CPU -Descending | Select-Object -First 10', 'Programs using the most CPU time', false],
    ['Get-Process | Sort-Object WS -Descending | Select-Object -First 10 Name, Id, WS', 'Programs using the most memory', false],
    ['Stop-Process -Name notepad', 'Close a frozen program by name (swap in its name)', false],
    ['Get-CimInstance Win32_StartupCommand | Select-Object Name, Command, Location', 'Programs that start with Windows', false],
    ['Get-CimInstance Win32_OperatingSystem | Select-Object LastBootUpTime', 'When the PC last restarted', false],
    ['Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 10', 'Most recently installed Windows updates', false],
    ['Get-PnpDevice -PresentOnly | Where-Object Status -ne \'OK\'', 'Devices with driver or hardware problems', false],
    ['Get-Volume', 'Free and used space on each drive', false],
    ['Get-ChildItem $HOME\\Downloads -Recurse -File | Sort-Object Length -Descending | Select-Object -First 20 Name, Length', 'Biggest files in your Downloads folder', false],
    ['Get-FileHash .\\file.iso -Algorithm SHA256', 'Check a download matches the publisher’s checksum', false],
    ['Get-Service | Where-Object Status -eq \'Running\'', 'Services that are running now', false],
    ['Restart-Service -Name Spooler', 'Clear a stuck print queue by restarting the print service', true],
    ['Get-NetIPConfiguration', 'IP address, gateway and DNS for each adapter', false],
    ['Clear-DnsClientCache', 'Clear the DNS cache', false],
    ['Test-Connection 1.1.1.1 -Count 4', 'Ping, PowerShell style', false],
    ['Get-NetTCPConnection -State Listen', 'Ports your PC is listening on', false],
    ['Get-MpComputerStatus', 'Microsoft Defender status and when it last updated', false],
    ['Update-MpSignature', 'Update Defender’s virus definitions', true],
    ['Start-MpScan -ScanType QuickScan', 'Run a Defender quick scan', true],
    ['Get-LocalUser', 'Local accounts and whether each is enabled', false],
    ['Get-ExecutionPolicy -List', 'Why scripts are blocked from running', false],
    ['Set-ExecutionPolicy -Scope CurrentUser RemoteSigned', 'Let your own scripts run (just for your account)', false],
    ['Checkpoint-Computer -Description "Before changes"', 'Make a restore point before big changes (System Protection must be on)', true],
  ] },
  network: { name: 'Network', list: [
    ['ipconfig /all', 'Your IP address, gateway and DNS servers (Windows)', false],
    ['ipconfig /flushdns', 'Clear the DNS cache when sites won\u2019t load (Windows)', false],
    ['netsh winsock reset', 'Reset the network stack, then restart (Windows)', true],
    ['ping 1.1.1.1', 'Check that you can reach the internet', false],
    ['tracert example.com', 'See where a connection slows or stops (Linux: traceroute)', false],
    ['nslookup example.com', 'Check what a name resolves to', false],
    ['Test-NetConnection example.com -Port 443', 'Test whether a port is reachable (PowerShell)', false],
    ['ipconfig /release && ipconfig /renew', 'Get a fresh IP address from the router (Windows)', false],
    ['netsh int ip reset', 'Reset TCP/IP settings, then restart (Windows)', true],
    ['netsh wlan show interfaces', 'Wi-Fi signal strength, band and link speed (Windows)', false],
    ['netsh wlan show wlanreport', 'Wi-Fi history report for dropouts (saved as an HTML file)', true],
    ['netstat -ano', 'Open connections with the process ID behind each (Windows)', false],
    ['arp -a', 'Devices your PC has seen on the local network', false],
    ['pathping example.com', 'Find where packet loss happens along the route (Windows)', false],
    ['Resolve-DnsName example.com -Server 1.1.1.1', 'Test a lookup against a specific DNS server (PowerShell)', false],
    ['Get-NetAdapter', 'Network adapters, status and link speed (PowerShell)', false],
    ['curl -I https://example.com', 'Check a website answers and see its headers', false],
    ['dig example.com', 'Detailed DNS lookup (Linux, macOS)', false],
    ['ss -tulpn', 'Listening ports and the programs using them (Linux; add sudo for names)', false],
  ] },
  hardware: { name: 'Drives & hardware', list: [
    ['Get-PhysicalDisk | Select FriendlyName, MediaType, HealthStatus', 'Drive type and health (PowerShell)', false],
    ['Get-CimInstance Win32_BIOS', 'BIOS/UEFI version and date (PowerShell)', false],
    ['Get-CimInstance Win32_PhysicalMemory | Select Manufacturer, Capacity, Speed', 'Installed RAM sticks and their speed (PowerShell)', false],
    ['mdsched', 'Windows Memory Diagnostic: tests RAM at the next restart', true],
    ['msinfo32', 'System Information: hardware, drivers and components', false],
    ['dxdiag', 'Graphics card, driver version and display info', false],
    ['devmgmt.msc', 'Device Manager: find devices with driver problems', false],
    ['diskmgmt.msc', 'Disk Management: drives, partitions and letters', true],
    ['sudo smartctl -a /dev/sda', 'Drive health and error counts (Linux; install smartmontools)', false],
    ['lsblk -f', 'Drives, partitions and file systems (Linux)', false],
    ['lspci -k', 'Hardware and the driver each device uses (Linux)', false],
    ['sensors', 'CPU and board temperatures (Linux; install lm-sensors)', false],
    ['sudo find / -xdev -size +1G 2>/dev/null', 'Find files bigger than 1 GB (Linux)', false],
  ] },
  linux: { name: 'Linux', list: [
    ['sudo apt update && sudo apt upgrade', 'Update everything (Debian, Ubuntu, Mint)', false],
    ['df -h', 'Free disk space per drive', false],
    ['du -sh * | sort -h', 'What is using space in this folder', false],
    ['free -h', 'Memory and swap in use', false],
    ['journalctl -p err -b', 'Errors logged since the last boot', false],
    ['systemctl --failed', 'Services that failed to start', false],
    ['ip a', 'Network interfaces and addresses', false],
    ['cat /etc/os-release', 'Which distro and version you are running', false],
    ['uname -r', 'Kernel version', false],
    ['uptime', 'How long since boot, and the system load', false],
    ['ps aux --sort=-%mem | head', 'Programs using the most memory', false],
    ['top', 'Live view of CPU and memory use (q to quit; htop is nicer if installed)', false],
    ['sudo dmesg -T | tail -50', 'Latest kernel messages: drivers, USB, disk errors', false],
    ['sudo apt --fix-broken install', 'Repair broken or half-installed packages', false],
    ['sudo apt autoremove', 'Remove packages nothing needs any more', false],
    ['flatpak update', 'Update Flatpak apps', false],
    ['sudo systemctl restart NetworkManager', 'Restart networking when Wi-Fi or Ethernet drops', false],
    ['sudo journalctl --vacuum-time=7d', 'Free space by keeping only a week of logs', false],
  ] },
};

let itFilter = 'all';   // group shown
let itCmdSet = 'windows';
const IT_SHOWN = 8;            // links per group before "Show all"
const itExpanded = new Set();  // groups opened with "Show all"

function itIcon(id, cls = 'ic') { const s = h('span', { class: 'it-ico', 'aria-hidden': 'true' }); s.innerHTML = `<svg class="${cls}"><use href="#${id}"/></svg>`; return s; }
const itHost = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const itNorm = (url) => (safeUrl(url) || '').replace(/\/+$/, '').toLowerCase();
function itMine() { return state.resources.filter((r) => r.category === 'it'); }
function itPinnedFor(url) { const n = itNorm(url); return state.resources.find((r) => r.pinned && itNorm(r.url) === n); }

function itTogglePin(link) {
  const mine = state.resources.find((r) => itNorm(r.url) === itNorm(link.url));
  if (mine && mine.pinned) {
    if (mine.fromLibrary) state.resources = state.resources.filter((r) => r !== mine); // a pinned built-in goes back to the library
    else mine.pinned = false;
    toast('Unpinned');
  } else if (mine) { mine.pinned = true; toast('Pinned to the top'); }
  else {
    state.resources.push({ id: uid(), title: link.title.slice(0, 140), url: safeUrl(link.url), category: 'it', group: link.group, pinned: true, fromLibrary: true, createdAt: Date.now() });
    toast('Pinned to the top');
  }
  commit();
}

function itLinkRow(link) {
  const pinned = !!itPinnedFor(link.url);
  const url = safeUrl(link.url);
  return h('li', { class: 'it-link' + (link.mine ? ' mine' : '') },
    h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' },
      h('span', { class: 'it-title' }, link.title),
      h('span', { class: 'it-note' }, link.note || itHost(url))),
    h('button', { type: 'button', class: 'it-pin' + (pinned ? ' on' : ''), 'aria-pressed': String(pinned), 'aria-label': (pinned ? 'Unpin ' : 'Pin ') + link.title, title: pinned ? 'Unpin' : 'Pin to the top', onclick: () => itTogglePin(link) }, pinned ? '★' : '☆'),
    link.mine && !link.fromLibrary && h('button', { type: 'button', class: 'icon-btn it-del', 'aria-label': 'Delete ' + link.title, title: 'Delete', onclick: () => { state.resources = state.resources.filter((r) => r.id !== link.id); commit(); } }, '✕'));
}

// Case- and hyphen-insensitive, so "wifi" finds "Wi-Fi" and "sysinternals" finds "SysInternals"
const itFold = (t) => (t || '').toLowerCase().replace(/[-\u2010-\u2015]/g, '');
function itMatches(q, ...fields) { return !q || itFold(q).split(/\s+/).filter(Boolean).every((w) => fields.some((f) => itFold(f).includes(w))); }

function renderItTile() {
  const tile = $('#tile-itlab'); if (!tile) return;
  const mine = itMine();
  const pins = mine.filter((r) => r.pinned).length;
  const total = Object.values(IT_LIBRARY).flat().length + mine.filter((r) => !r.fromLibrary).length;
  tile.textContent = pins ? `${pins} pinned · ${total} links` : `${total} links`;
}

function renderItLab() {
  renderItTile();
  const root = $('#itlab-groups'); if (!root) return;
  const q = ($('#itlab-q').value || '').trim().toLowerCase();

  // group chips and the add-form's group list (built once)
  if (!$('#itlab-chips').childElementCount) {
    $('#itlab-group').replaceChildren(...IT_GROUPS.map((g) => h('option', { value: g }, IT_GROUP_INFO[g].name)));
  }
  const chip = (key, label) => h('button', { type: 'button', class: itFilter === key ? 'active' : '', 'aria-pressed': String(itFilter === key), onclick: () => { itFilter = key; renderItLab(); } }, label);
  $('#itlab-chips').replaceChildren(chip('all', 'All'), ...IT_GROUPS.map((g) => chip(g, IT_GROUP_INFO[g].name)));

  // pinned row
  const pins = state.resources.filter((r) => r.pinned && r.category === 'it' && itMatches(q, r.title, r.url));
  $('#itlab-pinned').replaceChildren(...(pins.length
    ? [h('span', { class: 'it-pinned-label' }, '★ Pinned'), ...pins.map((r) => h('a', { class: 'it-pinned-chip', href: safeUrl(r.url), target: '_blank', rel: 'noopener noreferrer', title: itHost(r.url) },
        r.group ? itIcon(IT_GROUP_INFO[r.group].icon) : null, r.title))]
    : [h('span', { class: 'muted small' }, 'Tap ☆ on any link to pin your go-to sites here.')]));

  // group cards
  const mine = itMine();
  const cards = [];
  IT_GROUPS.forEach((g, gi) => {
    if (itFilter !== 'all' && itFilter !== g) return;
    const info = IT_GROUP_INFO[g];
    const libUrls = new Set(IT_LIBRARY[g].map(([, u]) => itNorm(u)));
    const links = [
      ...IT_LIBRARY[g].map(([title, url, note]) => ({ title, url, note, group: g })),
      ...mine.filter((r) => r.group === g && !libUrls.has(itNorm(r.url))).map((r) => ({ id: r.id, title: r.title, url: r.url, note: itHost(r.url), group: g, mine: true, fromLibrary: r.fromLibrary })),
    ].filter((l) => itMatches(q, l.title, l.note, l.url, info.name));
    if (!links.length && q) return;
    // Long groups show the first few plus your own links; filtering or picking one group shows everything
    const full = !!q || itFilter === g || itExpanded.has(g);
    const shown = full ? links : links.filter((l, i) => i < IT_SHOWN || l.mine);
    const hidden = links.length - shown.length;
    const card = h('article', { class: 'card it-group it-' + g, dataset: { group: g } },
      h('header', { class: 'it-group-head' },
        h('span', { class: 'it-badge' }, itIcon(info.icon)),
        h('div', {}, h('h3', {}, info.name), h('p', { class: 'muted small' }, info.blurb)),
        h('span', { class: 'it-count', title: links.length + ' links' }, String(links.length))),
      h('ul', { class: 'it-links' }, ...shown.map(itLinkRow)),
      (hidden > 0 || (itExpanded.has(g) && !q && itFilter !== g)) && h('button', { type: 'button', class: 'ghost it-more', 'aria-expanded': String(hidden === 0),
        onclick: () => { itExpanded.has(g) ? itExpanded.delete(g) : itExpanded.add(g); renderItLab(); } },
        hidden > 0 ? `Show all ${links.length}` : 'Show fewer'));
    card.style.setProperty('--i', gi);
    cards.push(card);
  });
  // My links without a group (saved from Research as IT & tech)
  const loose = mine.filter((r) => !r.group && itMatches(q, r.title, r.url));
  if (loose.length && itFilter === 'all') {
    cards.push(h('article', { class: 'card it-group it-mine', dataset: { group: 'mine' } },
      h('header', { class: 'it-group-head' }, h('span', { class: 'it-badge' }, itIcon('i-link')), h('div', {}, h('h3', {}, 'From Research'), h('p', { class: 'muted small' }, 'Your IT & tech links saved on the Research page')), h('span', { class: 'it-count' }, String(loose.length))),
      h('ul', { class: 'it-links' }, ...loose.map((r) => itLinkRow({ id: r.id, title: r.title, url: r.url, note: itHost(r.url), mine: true })))));
  }
  if (!cards.length) cards.push(h('p', { class: 'empty it-none' }, 'Nothing matches that filter.'));
  root.replaceChildren(...cards);

  renderItCommands(q);
}

function copyText(text, btn) {
  const done = () => { btn.textContent = 'Copied ✓'; btn.classList.add('ok'); setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('ok'); }, 1400); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => selectCode(btn));
  else selectCode(btn);
}
function selectCode(btn) {
  const code = btn.parentElement.querySelector('code');
  const r = document.createRange(); r.selectNodeContents(code);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  toast('Selected: press Ctrl+C to copy');
}

function renderItCommands(q = '') {
  const tabs = $('#itlab-cmd-tabs'), list = $('#itlab-cmds'); if (!list) return;
  tabs.replaceChildren(...Object.entries(IT_COMMANDS).map(([k, v]) => h('button', { type: 'button', role: 'tab', class: itCmdSet === k ? 'active' : '', 'aria-selected': String(itCmdSet === k), onclick: () => { itCmdSet = k; renderItCommands(($('#itlab-q').value || '').trim().toLowerCase()); } }, v.name)));
  // A filter searches every set, so "dns" finds the network commands from any tab
  const rows = q
    ? Object.values(IT_COMMANDS).flatMap((s) => s.list).filter(([c, d]) => itMatches(q, c, d))
    : IT_COMMANDS[itCmdSet].list;
  list.replaceChildren(...rows.map(([cmd, what, admin]) => h('li', { class: 'it-cmd' },
    h('div', { class: 'it-cmd-text' },
      h('code', {}, cmd),
      h('span', { class: 'muted small' }, what, admin ? ' ' : '', admin ? h('span', { class: 'adm' }, 'Admin') : null)),
    h('button', { type: 'button', class: 'ghost it-copy', 'aria-label': 'Copy ' + cmd, onclick: (e) => copyText(cmd, e.currentTarget) }, 'Copy'))));
  if (!rows.length) list.append(h('li', { class: 'empty' }, 'No commands match.'));
}

function initItLab() {
  if (!$('#itlab-form')) return;
  let t;
  $('#itlab-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(renderItLab, 120); });
  $('#itlab-add-btn').addEventListener('click', () => {
    const f = $('#itlab-form'); f.hidden = !f.hidden;
    $('#itlab-add-btn').setAttribute('aria-expanded', String(!f.hidden));
    $('#itlab-add-btn').textContent = f.hidden ? '+ Add link' : 'Close';
    if (!f.hidden) $('#itlab-title').focus();
  });
  $('#itlab-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = safeUrl(withScheme($('#itlab-url').value || ''));
    const title = $('#itlab-title').value.trim();
    if (!url || !title) { toast('That link doesn\u2019t look right'); return; }
    const group = IT_GROUPS.includes($('#itlab-group').value) ? $('#itlab-group').value : 'fixes';
    const pinned = $('#itlab-pinit').checked;
    state.resources.push({ id: uid(), title: title.slice(0, 140), url, category: 'it', group, ...(pinned ? { pinned: true } : {}), createdAt: Date.now() });
    e.target.reset();
    e.target.hidden = true; $('#itlab-add-btn').textContent = '+ Add link'; $('#itlab-add-btn').setAttribute('aria-expanded', 'false');
    itFilter = 'all';
    commit();
    toast(`Saved to ${IT_GROUP_INFO[group].name}`);
  });
  renderItLab();
}
initItLab();
