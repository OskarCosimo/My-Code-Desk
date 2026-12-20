# minify.ps1

<#
.SYNOPSIS
    Zero-dependency minifier for My WYSIWYG JS and CSS files (core and plugins).
.DESCRIPTION
    Processes .js and .css files in SourceDir (excluding OutDir and *.min.* files),
    writes minified outputs to OutDir preserving folder structure, and prints a
    size reduction report. Uses UTF-8 without BOM.
.PARAMETER SourceDir
    Root directory containing source JS/CSS files. Defaults to current directory.
.PARAMETER OutDir
    Destination directory for minified files. Defaults to "dist".
.PARAMETER IncludePlugins
    Include files inside the "plugins" subfolder. Defaults to $true.
#>
param(
    [string]$SourceDir = ".",
    [string]$OutDir = "dist",
    [bool]$IncludePlugins = $true
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Test-IsIdentChar {
    param([char]$c)
    return ([char]::IsLetterOrDigit($c) -or $c -eq '_' -or $c -eq '$')
}

function Test-RegexAllowedAfter {
    param(
        [char]$PrevSig,
        [string]$PrevWord
    )
    if ($PrevSig -eq [char]0) { return $true }
    $regexPrefixChars = '([,;:={}\!\?&\|\+\-\*\%\^~<>'
    if ($regexPrefixChars.IndexOf($PrevSig) -ge 0) { return $true }
    if ($PrevWord -ne "") {
        $keywords = @(
            'return', 'throw', 'case', 'typeof', 'void', 'delete',
            'in', 'instanceof', 'of', 'new', 'else', 'do', 'yield', 'await'
        )
        if ($keywords -contains $PrevWord) { return $true }
    }
    return $false
}

function Minify-JavaScript {
    param([string]$Content)

    $len = $Content.Length
    $sb = New-Object System.Text.StringBuilder($len)
    $i = 0
    $pendingNewline = $false
    $pendingSpace = $false
    $prevSig = [char]0
    $lastEmitted = [char]0
    $prevWord = ""
    $currentWord = New-Object System.Text.StringBuilder

    # Characters where surrounding horizontal spaces can be safely removed
    $tightPunct = ';,(){}[]?:=<>&|!*%^~'

    while ($i -lt $len) {
        $c = $Content[$i]
        $next = if ($i + 1 -lt $len) { $Content[$i + 1] } else { [char]0 }

        # Line comments
        if ($c -eq '/' -and $next -eq '/') {
            $i += 2
            while ($i -lt $len -and $Content[$i] -ne "`n" -and $Content[$i] -ne "`r") {
                $i++
            }
            if ($sb.Length -gt 0) {
                $pendingNewline = $true
            }
            continue
        }

        # Block comments
        if ($c -eq '/' -and $next -eq '*') {
            $i += 2
            while ($i + 1 -lt $len -and -not ($Content[$i] -eq '*' -and $Content[$i + 1] -eq '/')) {
                $i++
            }
            $i += 2
            if ($sb.Length -gt 0) {
                $pendingSpace = $true
            }
            continue
        }

        # Whitespace handling
        if ($c -eq "`r") {
            $i++
            continue
        }
        if ($c -eq "`n") {
            if ($currentWord.Length -gt 0) {
                $prevWord = $currentWord.ToString()
                $null = $currentWord.Clear()
            }
            if ($sb.Length -gt 0) {
                $pendingNewline = $true
            }
            $i++
            continue
        }
        if ($c -eq ' ' -or $c -eq "`t") {
            if ($currentWord.Length -gt 0) {
                $prevWord = $currentWord.ToString()
                $null = $currentWord.Clear()
            }
            if ($sb.Length -gt 0) {
                $pendingSpace = $true
            }
            $i++
            continue
        }

        # Emit separator if needed before writing next token
        if ($sb.Length -gt 0) {
            if ($pendingNewline) {
                # Keep newline unless safely bounded by punctuation that cannot trigger ASI issues
                $omitNewline = ($prevSig -eq ';' -or $prevSig -eq '{' -or $prevSig -eq ',' -or $c -eq '}' -or $lastEmitted -eq "`n")
                if (-not $omitNewline) {
                    $null = $sb.Append("`n")
                    $lastEmitted = "`n"
                }
            }
            elseif ($pendingSpace) {
                $bothIdent = (Test-IsIdentChar $lastEmitted) -and (Test-IsIdentChar $c)
                $avoidMerge = (
                    ($lastEmitted -eq '+' -and $c -eq '+') -or
                    ($lastEmitted -eq '-' -and $c -eq '-') -or
                    ($lastEmitted -eq '/' -and ($c -eq '/' -or $c -eq '*'))
                )
                $lastIsTight = ($tightPunct.IndexOf($lastEmitted) -ge 0)
                $currIsTight = ($tightPunct.IndexOf($c) -ge 0)

                if ($bothIdent -or $avoidMerge -or (-not $lastIsTight -and -not $currIsTight)) {
                    $null = $sb.Append(' ')
                    $lastEmitted = ' '
                }
            }
        }
        $pendingNewline = $false
        $pendingSpace = $false

        # String and template literals
        if ($c -eq "'" -or $c -eq '"' -or $c -eq '`') {
            $quote = $c
            $null = $sb.Append($c)
            $i++
            while ($i -lt $len) {
                $sc = $Content[$i]
                $null = $sb.Append($sc)
                if ($sc -eq '\' -and $i + 1 -lt $len) {
                    $i++
                    $null = $sb.Append($Content[$i])
                }
                elseif ($sc -eq $quote) {
                    $i++
                    break
                }
                $i++
            }
            $prevSig = $quote
            $lastEmitted = $quote
            $prevWord = ""
            $null = $currentWord.Clear()
            continue
        }

        # Regex literal detection
        if ($c -eq '/' -and (Test-RegexAllowedAfter -PrevSig $prevSig -PrevWord $prevWord)) {
            $null = $sb.Append($c)
            $i++
            $inCharClass = $false
            while ($i -lt $len) {
                $rc = $Content[$i]
                $null = $sb.Append($rc)
                if ($rc -eq '\' -and $i + 1 -lt $len) {
                    $i++
                    $null = $sb.Append($Content[$i])
                }
                elseif ($rc -eq '[') {
                    $inCharClass = $true
                }
                elseif ($rc -eq ']') {
                    $inCharClass = $false
                }
                elseif ($rc -eq '/' -and -not $inCharClass) {
                    $i++
                    # Consume regex flags
                    while ($i -lt $len -and [char]::IsLetter($Content[$i])) {
                        $null = $sb.Append($Content[$i])
                        $i++
                    }
                    break
                }
                $i++
            }
            $prevSig = '/'
            $lastEmitted = $sb[$sb.Length - 1]
            $prevWord = ""
            $null = $currentWord.Clear()
            continue
        }

        # Track identifier words for regex-prefix detection
        if (Test-IsIdentChar $c) {
            $null = $currentWord.Append($c)
        }
        else {
            if ($currentWord.Length -gt 0) {
                $prevWord = $currentWord.ToString()
                $null = $currentWord.Clear()
            }
            else {
                $prevWord = ""
            }
        }

        $null = $sb.Append($c)
        $prevSig = $c
        $lastEmitted = $c
        $i++
    }

    return $sb.ToString().Trim()
}

function Minify-Css {
    param([string]$Content)

    $len = $Content.Length
    $sb = New-Object System.Text.StringBuilder($len)
    $i = 0
    $pendingSpace = $false
    $lastEmitted = [char]0
    # Do not strip spaces around '+' or '-' so CSS calc() expressions stay valid
    $tightCssPunct = '{}:;,>~'

    while ($i -lt $len) {
        $c = $Content[$i]
        $next = if ($i + 1 -lt $len) { $Content[$i + 1] } else { [char]0 }

        # Strip CSS comments
        if ($c -eq '/' -and $next -eq '*') {
            $i += 2
            while ($i + 1 -lt $len -and -not ($Content[$i] -eq '*' -and $Content[$i + 1] -eq '/')) {
                $i++
            }
            $i += 2
            continue
        }

        # Collapse whitespace
        if ([char]::IsWhiteSpace($c)) {
            if ($sb.Length -gt 0) {
                $pendingSpace = $true
            }
            $i++
            continue
        }

        # Preserve quoted strings verbatim
        if ($c -eq "'" -or $c -eq '"') {
            if ($pendingSpace -and $tightCssPunct.IndexOf($lastEmitted) -lt 0) {
                $null = $sb.Append(' ')
            }
            $pendingSpace = $false
            $quote = $c
            $null = $sb.Append($c)
            $i++
            while ($i -lt $len) {
                $sc = $Content[$i]
                $null = $sb.Append($sc)
                if ($sc -eq '\' -and $i + 1 -lt $len) {
                    $i++
                    $null = $sb.Append($Content[$i])
                }
                elseif ($sc -eq $quote) {
                    $i++
                    break
                }
                $i++
            }
            $lastEmitted = $quote
            continue
        }

        # Drop trailing semicolon immediately before '}'
        if ($c -eq '}' -and $sb.Length -gt 0 -and $sb[$sb.Length - 1] -eq ';') {
            $sb.Length -= 1
            $lastEmitted = if ($sb.Length -gt 0) { $sb[$sb.Length - 1] } else { [char]0 }
        }

        if ($pendingSpace -and $sb.Length -gt 0) {
            $lastIsTight = ($tightCssPunct.IndexOf($lastEmitted) -ge 0)
            $currIsTight = ($tightCssPunct.IndexOf($c) -ge 0)
            if (-not $lastIsTight -and -not $currIsTight) {
                $null = $sb.Append(' ')
            }
        }
        $pendingSpace = $false

        $null = $sb.Append($c)
        $lastEmitted = $c
        $i++
    }

    return $sb.ToString().Trim()
}

$resolvedSource = (Resolve-Path -Path $SourceDir).Path
$resolvedOut = [System.IO.Path]::GetFullPath((Join-Path -Path $resolvedSource -ChildPath $OutDir))

if (-not (Test-Path -Path $resolvedOut)) {
    $null = New-Item -ItemType Directory -Path $resolvedOut -Force
}

$targets = @()
$targets += Get-ChildItem -Path $resolvedSource -File | Where-Object {
    ($_.Extension -eq '.js' -or $_.Extension -eq '.css') -and
    ($_.Name -notlike '*.min.js') -and
    ($_.Name -notlike '*.min.css')
}

if ($IncludePlugins) {
    $pluginsDir = Join-Path -Path $resolvedSource -ChildPath "plugins"
    if (Test-Path -Path $pluginsDir) {
        $targets += Get-ChildItem -Path $pluginsDir -File -Recurse | Where-Object {
            ($_.Extension -eq '.js' -or $_.Extension -eq '.css') -and
            ($_.Name -notlike '*.min.js') -and
            ($_.Name -notlike '*.min.css')
        }
    }
}

if ($targets.Count -eq 0) {
    Write-Host "No JS/CSS source files found in '$resolvedSource'." -ForegroundColor Yellow
    exit 0
}

$totalOrig = 0
$totalMin = 0
$results = @()

foreach ($file in $targets) {
    $rawContent = [System.IO.File]::ReadAllText($file.FullName, $utf8NoBom)
    $origBytes = $utf8NoBom.GetByteCount($rawContent)

    if ($file.Extension -eq '.js') {
        $minContent = Minify-JavaScript -Content $rawContent
        $outName = [System.IO.Path]::GetFileNameWithoutExtension($file.Name) + ".min.js"
    }
    else {
        $minContent = Minify-Css -Content $rawContent
        $outName = [System.IO.Path]::GetFileNameWithoutExtension($file.Name) + ".min.css"
    }

    $minBytes = $utf8NoBom.GetByteCount($minContent)
    $relDir = $file.DirectoryName.Substring($resolvedSource.Length).TrimStart('\', '/')
    $targetDir = if ($relDir) { Join-Path -Path $resolvedOut -ChildPath $relDir } else { $resolvedOut }

    if (-not (Test-Path -Path $targetDir)) {
        $null = New-Item -ItemType Directory -Path $targetDir -Force
    }

    $outPath = Join-Path -Path $targetDir -ChildPath $outName
    [System.IO.File]::WriteAllText($outPath, $minContent, $utf8NoBom)

    $savedBytes = $origBytes - $minBytes
    $pct = if ($origBytes -gt 0) { [Math]::Round(($savedBytes / $origBytes) * 100, 1) } else { 0 }

    $totalOrig += $origBytes
    $totalMin += $minBytes

    $relDisplay = if ($relDir) { "$relDir/$($file.Name)" } else { $file.Name }
    $results += [PSCustomObject]@{
        File      = $relDisplay
        Original  = "$origBytes B"
        Minified  = "$minBytes B"
        Saved     = "$savedBytes B"
        Reduction = "$pct%"
    }
}

$totalSaved = $totalOrig - $totalMin
$totalPct = if ($totalOrig -gt 0) { [Math]::Round(($totalSaved / $totalOrig) * 100, 1) } else { 0 }

Write-Host ""
Write-Host "Minification complete -> $resolvedOut" -ForegroundColor Green
$results | Format-Table -AutoSize
Write-Host "Total: $totalOrig B -> $totalMin B (saved $totalSaved B, $totalPct%)" -ForegroundColor Cyan