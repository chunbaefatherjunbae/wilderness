export function schedule(queue, event) {
    let i = queue.length;
    while (i > 0 && (queue[i - 1].at > event.at || (queue[i - 1].at === event.at && queue[i - 1].seq > event.seq)))
        i--;
    queue.splice(i, 0, event);
}
/** Removes and returns every event due at or before `now`, in order. */
export function takeDue(queue, now) {
    let n = 0;
    while (n < queue.length && queue[n].at <= now)
        n++;
    return queue.splice(0, n);
}
