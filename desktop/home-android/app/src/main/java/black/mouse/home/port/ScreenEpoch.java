package black.mouse.home.port;


/** Serializes capture epochs across the encoder, socket writer and main thread. */
final class ScreenEpoch {
    static final long NONE=-1;
    private long value;
    private boolean active,pausePending,closed;

    synchronized long current(){return value;}
    synchronized boolean active(){return !closed&&active;}
    synchronized boolean valid(long expected){return !closed&&active&&value==expected;}

    synchronized long observeLock(boolean locked){
        if(closed||!locked||!active)return NONE;
        active=false;pausePending=true;return ++value;
    }
    synchronized long prepare(long expected,Runnable reset){
        if(closed||pausePending||value!=expected)return NONE;
        active=false;++value;reset.run();active=true;return value;
    }
    synchronized void pause(Runnable effect){
        if(closed)return;
        active=false;++value;
        effect.run();pausePending=false;
    }
    synchronized boolean acknowledgePause(long expected,Runnable effect){
        if(closed||active||!pausePending||value!=expected)return false;
        effect.run();pausePending=false;return true;
    }
    synchronized void close(){closed=true;active=false;pausePending=false;++value;}
}
