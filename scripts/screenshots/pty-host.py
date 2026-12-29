"""Runs a program in a pseudo-terminal, for terminal.js: pty-host.py cols rows program args...

What arrives on stdin is typed into the terminal, and what the program draws goes to stdout. The
program ends when stdin does.
"""
import fcntl
import os
import pty
import select
import signal
import struct
import sys
import termios

cols, rows, program = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3:]
child, master = pty.fork()
if child == 0:
    # Before the program looks at the size of its terminal
    fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
    os.execvp(program[0], program)

while True:
    ready, _, _ = select.select([0, master], [], [])
    try:
        if master in ready:
            data = os.read(master, 65536)
            if not data:
                break
            os.write(1, data)
        if 0 in ready:
            typed = os.read(0, 65536)
            if not typed:
                os.kill(child, signal.SIGHUP)
                break
            os.write(master, typed)
    except OSError:
        # The program has ended and taken its terminal with it
        break
