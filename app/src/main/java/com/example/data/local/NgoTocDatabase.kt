package com.example.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.TypeConverters

@Database(
    entities = [
        MemberEntity::class,
        RelationshipEntity::class,
        TetScheduleEntity::class,
        SupportRequestEntity::class,
        NgoTocKnowledgeEntity::class
    ],
    version = 2,
    exportSchema = false
)
@TypeConverters(NgoTocConverters::class)
abstract class NgoTocDatabase : RoomDatabase() {
    abstract fun ngoTocDao(): NgoTocDao

    companion object {
        @Volatile
        private var INSTANCE: NgoTocDatabase? = null

        fun getInstance(context: Context): NgoTocDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    NgoTocDatabase::class.java,
                    "ngotoc_ai.db"
                ).fallbackToDestructiveMigration(dropAllTables = true)
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
