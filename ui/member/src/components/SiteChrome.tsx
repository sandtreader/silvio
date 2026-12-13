// Site chrome (decision #15): the slim brochure-style header, rendered by
// the app itself because the service worker bypasses any server-side
// injection into index.html. Brand, nav and branding come from the public
// GET /shell endpoint; the session corner from the auth context, so it is
// always truthful about who is logged in. The links are plain full-page
// anchors — they leave the SPA for the server-rendered brochure — so the
// component takes no router dependency and mounts outside RouterProvider.
// Must stay visually in step with the brochure's own header
// (server/src/api/brochure.ts: SHELL_STYLE + shellHeader).
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { useEffect, useId, useState } from 'react';
import type { ShellInfo } from '@silvio/ui-shared';
import { useAuth } from '../api/auth';
import { useClient } from '../api/client';

const NAV_LINK = { color: '#205a3b' } as const;

export function SiteChrome() {
  const client = useClient();
  const { me } = useAuth();
  const [info, setInfo] = useState<ShellInfo | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const navId = useId();

  // Fetched on mount and again when the member changes (login/logout):
  // members-visibility nav pages appear only for a recognised session (#13).
  const memberId = me?.member.id;
  useEffect(() => {
    let stale = false;
    client
      .shellInfo()
      .then((shell) => {
        if (!stale) setInfo(shell);
      })
      .catch(() => {
        // e.g. an unknown host: no chrome beats a wrong one.
        if (!stale) setInfo(null);
      });
    return () => {
      stale = true;
    };
  }, [client, memberId]);

  // While loading or after a failure the app renders chrome-less.
  if (info === null) return null;

  const { group, branding, navPages } = info;
  return (
    <>
    <Box
      component="header"
      sx={{
        px: 1.5,
        py: 1,
        bgcolor: '#f6f6f2',
        color: '#1a1a1a',
        borderBottom: '1px solid #ddd',
        ...(branding.headerImageId !== undefined && {
          backgroundImage: `url('/i/${branding.headerImageId}')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }),
        // Installed PWA: the app owns the whole window, no brochure framing
        // — the same media query hides the brochure's header (#12, #15).
        '@media (display-mode: standalone)': { display: 'none' },
      }}
    >
      {/* Scrim (#27): the bar's own light backing keeps the dark text
          legible over whatever header image a group uploads. */}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'baseline',
          columnGap: 3,
          rowGap: 1,
          px: 1,
          py: 0.5,
          borderRadius: 1.5,
          bgcolor: 'rgba(246, 246, 242, 0.88)',
        }}
      >
        <Link
          href="/"
          underline="none"
          sx={{ mr: 'auto', fontSize: '1.25rem', fontWeight: 700, color: 'inherit' }}
        >
          {branding.logoImageId !== undefined && (
            <Box
              component="img"
              src={`/i/${branding.logoImageId}`}
              alt=""
              sx={{ height: '1.5em', verticalAlign: 'middle', mr: 0.5 }}
            />
          )}
          {group.name}
        </Link>
        {/* Phone (#27): the nav folds behind Menu so the header stays one
            row; at sm and up the button hides and the nav is always shown. */}
        <ButtonBase
          aria-expanded={menuOpen}
          aria-controls={navId}
          onClick={() => setMenuOpen((open) => !open)}
          sx={{
            display: { xs: 'inline-flex', sm: 'none' },
            font: 'inherit',
            fontWeight: 600,
            color: NAV_LINK.color,
            borderRadius: 1,
            px: 0.5,
          }}
        >
          <span aria-hidden="true">☰&nbsp;</span>Menu
        </ButtonBase>
        <Box
          component="nav"
          id={navId}
          sx={{
            display: { xs: menuOpen ? 'flex' : 'none', sm: 'flex' },
            flexBasis: { xs: '100%', sm: 'auto' },
            flexDirection: { xs: 'column', sm: 'row' },
            flexWrap: 'wrap',
            gap: { xs: 1, sm: 2 },
            pb: { xs: 0.5, sm: 0 },
          }}
        >
          <Link href="/" sx={NAV_LINK}>
            Home
          </Link>
          {navPages.map((page) => (
            <Link key={page.slug} href={`/p/${page.slug}`} sx={NAV_LINK}>
              {page.title}
            </Link>
          ))}
          <Link href="/news" sx={NAV_LINK}>
            News
          </Link>
          <Link href="/market" sx={NAV_LINK}>
            Market
          </Link>
          {me !== null && <Typography component="span">{me.member.displayName}</Typography>}
        </Box>
      </Box>
    </Box>
    {info.member?.acting === true && (
      // Acting banner (#24): /shell's displayName is the acted-for member's
      // while acting. Stop clears the session context server-side, then a
      // full reload drops everything cached about the member.
      // Slim (#27): body2 and tight padding so it costs one short line.
      <Typography
        variant="body2"
        sx={{
          px: 2.5,
          py: 0.5,
          bgcolor: '#cfe2ff',
          color: '#084298',
          borderBottom: '1px solid #9ec5fe',
        }}
      >
        Acting for {info.member.displayName} —{' '}
        <Link
          component="button"
          sx={{ color: 'inherit', fontWeight: 700, verticalAlign: 'baseline' }}
          onClick={() => {
            void client.stopActing().then(() => window.location.reload());
          }}
        >
          Stop
        </Link>
      </Typography>
    )}
    {info.suspended === true && (
      // Suspension banner (#20): mirrors the brochure's amber notice.
      <Typography
        sx={{
          px: 2.5,
          py: 1,
          bgcolor: '#fff3cd',
          color: '#664d03',
          borderBottom: '1px solid #ffe69c',
        }}
      >
        This group is currently suspended — trading is paused.
      </Typography>
    )}
    </>
  );
}
