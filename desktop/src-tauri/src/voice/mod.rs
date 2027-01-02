//! Hears on this computer which words are sung and when, and puts a text there. A speech model
//! (GigaAM v4, Russian and English) tells how likely every letter is at every moment; the words are
//! known from the text, so only their place has to be found. Off until the listener asks for it: the
//! model and the library that runs it are downloaded then.

mod align;
mod commands;
mod helper;
mod install;
mod numbers;
mod phrases;
mod place;
mod sound;
mod weights;

pub use commands::*;
pub use helper::run_if_asked;
