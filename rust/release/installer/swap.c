#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

// Both paths must be real directories on the same volume under the caller's private stage.
int main(int argc, char **argv) {
    if (argc != 4 || (strcmp(argv[1],"swap") && strcmp(argv[1],"new"))) return 2;
    unsigned flags = !strcmp(argv[1],"swap") ? RENAME_SWAP : RENAME_EXCL;
    for (int i=2; i<=(flags==RENAME_SWAP?3:2); ++i) {
        struct stat st;
        if (lstat(argv[i], &st) || !S_ISDIR(st.st_mode) || st.st_uid != geteuid()) return 3;
    }
    if (renamex_np(argv[2], argv[3], flags)) { perror("Atomic install"); return 1; }
    return 0;
}
