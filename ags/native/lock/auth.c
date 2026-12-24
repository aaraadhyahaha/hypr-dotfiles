// tacet-auth: reads a password from stdin and asks PAM whether it is the current user's.
// Exit status: 0 yes, 1 no, 2 PAM couldn't be asked. PAM's own messages go to stdout.
#include <errno.h>
#include <pwd.h>
#include <security/pam_appl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <unistd.h>

#ifdef TEST_CONFDIR // rebuild.sh --test: rules of its own, so a test never counts as a failed login
#define RULES TEST_CONFDIR
#else
#define RULES "/etc/pam.d"
#endif
#define OWN "tacet-lock"    // login/install.sh puts it there: the password opens the keyring too
#define SPARE "hyprlock"    // installed with hyprlock: the same password, the keyring stays as it is

static char password[1024];

static void forget(struct pam_response *r, int n) {
  for (int i = 0; i < n; i++)
    if (r[i].resp) {
      explicit_bzero(r[i].resp, strlen(r[i].resp));
      free(r[i].resp);
    }
  free(r);
}

static int converse(int n, const struct pam_message **msg, struct pam_response **out, void *data) {
  (void)data;
  if (n <= 0 || n > PAM_MAX_NUM_MSG) return PAM_CONV_ERR;
  struct pam_response *r = calloc(n, sizeof *r);
  if (!r) return PAM_BUF_ERR;
  for (int i = 0; i < n; i++) {
    switch (msg[i]->msg_style) {
    case PAM_PROMPT_ECHO_OFF:
      if (!(r[i].resp = strdup(password))) {
        forget(r, n);
        return PAM_BUF_ERR;
      }
      break;
    case PAM_ERROR_MSG:
    case PAM_TEXT_INFO:
      printf("%s\n", msg[i]->msg);
      break;
    default: // a question a lock screen can't answer
      forget(r, n);
      return PAM_CONV_ERR;
    }
  }
  *out = r;
  return PAM_SUCCESS;
}

int main(void) {
  prctl(PR_SET_DUMPABLE, 0);
  mlock(password, sizeof password);

  size_t len = 0;
  for (;;) {
    ssize_t n = read(STDIN_FILENO, password + len, sizeof password - 1 - len);
    if (n < 0 && errno == EINTR) continue;
    if (n < 0) return 2;
    if (n == 0) break;
    len += n;
    if (len == sizeof password - 1) return 1; // longer than any real one
  }
  password[len] = 0;

  struct passwd *me = getpwuid(getuid());
  if (!me) return 2;
  struct pam_conv conv = {converse, NULL};
  pam_handle_t *pam = NULL;
  const char *service = access(RULES "/" OWN, R_OK) == 0 ? OWN : SPARE;
#ifdef TEST_CONFDIR
  int rc = pam_start_confdir(service, me->pw_name, &conv, TEST_CONFDIR, &pam);
#else
  int rc = pam_start(service, me->pw_name, &conv, &pam);
#endif
  if (rc != PAM_SUCCESS) return 2;
  rc = pam_authenticate(pam, 0);
  if (rc == PAM_SUCCESS) pam_setcred(pam, PAM_REFRESH_CRED);
  explicit_bzero(password, sizeof password);
  pam_end(pam, rc);
  fflush(stdout);

  switch (rc) {
  case PAM_SUCCESS:
    return 0;
  case PAM_AUTH_ERR:
  case PAM_MAXTRIES:
  case PAM_PERM_DENIED:
  case PAM_USER_UNKNOWN:
    return 1;
  default:
    return 2;
  }
}
